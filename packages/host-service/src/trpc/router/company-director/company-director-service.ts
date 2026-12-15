import { randomUUID } from "node:crypto";
import type {
	ChatRuntime,
	CompanyDirectorPlanRow,
} from "@superset/chat-runtime";
import {
	canonicalizeSessionFamilies,
	chatJournal,
	chatSessionsLocal,
	companyDirectorPlans,
	companyGoals,
	coordinatorRequests,
	sessionChangeItems,
	sessionChangeSets,
	sessionProjects,
} from "@superset/chat-runtime";
import { inferProjectAppearance } from "@superset/shared/project-appearance";
import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, lte, ne, or, sql } from "drizzle-orm";
import type { HostServiceContext } from "../../../types";
import { createCallerFactory } from "../../index";
import {
	type SessionStateSnapshot,
	undoSessionChangeSet,
} from "../session-hygiene/hygiene-service";
import { findRepoIconDataUrl } from "../session-projects/repo-icon";
import { sessionActivity, unreadReplies } from "../sessions/session-activity";
import {
	createChatSessionInWorkspace,
	pickLeadChatAgent,
	requireChatRuntime,
	restartStoppedChat,
} from "../sessions/session-service";
import { resolveSessionTitle } from "../sessions/session-title";
import { workspacesRouter } from "../workspaces/workspaces";
import {
	type DirectorOperation,
	directorOperationsSchema,
	toOperationView,
} from "./plans";

const createWorkspaceCaller = createCallerFactory(workspacesRouter);
const MAX_READ_MESSAGE_CHARS = 4000;
const MAX_ATTENTION = 50;

const RUNNING_STATUSES = new Set(["running", "starting", "in_progress"]);
const WAITING_STATUSES = new Set([
	"waiting",
	"needs_input",
	"awaiting_input",
	"permission",
	"paused",
]);

type SessionRow = typeof chatSessionsLocal.$inferSelect;

export type LeadStatus =
	| "unassigned"
	| "idle"
	| "working"
	| "waiting"
	| "report_ready";

export type DirectorStatus =
	| "calm"
	| "working"
	| "thinking"
	| "waiting"
	| "plan_ready";

export type CompanyOverview = {
	stats: {
		running: number;
		waiting: number;
		unread: number;
		backgroundTasks: number;
	};
	projects: Array<{
		id: string;
		name: string;
		color: string | null;
		iconUrl: string | null;
		leadSessionId: string | null;
		leadWorkspaceId: string | null;
		leadStatus: LeadStatus;
		runningCount: number;
		waitingCount: number;
		unreadCount: number;
		sessionCount: number;
	}>;
	attention: Array<{
		sessionId: string;
		workspaceId: string;
		projectId: string | null;
		projectName: string | null;
		title: string;
		status: "waiting" | "unread" | "running";
		code: string | null;
		updatedAt: number;
	}>;
	director: {
		pendingRequests: number;
		goalsForReview: number;
		sessionId: string | null;
		workspaceId: string | null;
		status: DirectorStatus;
		runningSince: number | null;
		waitingCount: number;
		runningCount: number;
	};
};

let directorMutex: Promise<unknown> = Promise.resolve();

function activeDirectorRow(chat: ChatRuntime): SessionRow | undefined {
	return chat.db
		.select()
		.from(chatSessionsLocal)
		.where(
			and(
				eq(chatSessionsLocal.sessionKind, "company_lead"),
				ne(chatSessionsLocal.relationType, "archive"),
				eq(chatSessionsLocal.closedByUser, false),
			),
		)
		.orderBy(desc(chatSessionsLocal.updatedAt))
		.limit(1)
		.get();
}

export function getCompanyDirector(ctx: HostServiceContext) {
	const chat = requireChatRuntime(ctx);
	const row = activeDirectorRow(chat);
	return {
		director: row
			? {
					sessionId: row.sessionId,
					workspaceId: row.scopeId,
					title: resolveSessionTitle(chat.db, row),
					status: effectiveStatus(chat, row),
				}
			: null,
	};
}

export function getOrCreateCompanyDirector(
	ctx: HostServiceContext,
	input: { agent?: string; title?: string } = {},
): Promise<{ workspaceId: string; sessionId: string; created: boolean }> {
	const run = directorMutex.then(async () => {
		const chat = requireChatRuntime(ctx);
		const existing = activeDirectorRow(chat);
		if (existing) {
			return {
				workspaceId: existing.scopeId,
				sessionId: existing.sessionId,
				created: false,
			};
		}
		const agent = pickLeadChatAgent(ctx, input.agent);
		const createdWorkspace = await createWorkspaceCaller(ctx).createSession({
			name: "company-director",
		});
		const workspaceId = createdWorkspace.workspace.id;
		const created = await createChatSessionInWorkspace(ctx, {
			workspaceId,
			agent,
			sessionKind: "company_lead",
			title: input.title ?? "Coordinator",
		});
		return { workspaceId, sessionId: created.sessionId, created: true };
	});
	directorMutex = run.then(
		() => undefined,
		() => undefined,
	);
	return run;
}

function effectiveStatus(chat: ChatRuntime, row: SessionRow): string {
	return sessionActivity(chat, row).status;
}

function extractTicketCode(
	title: string,
	repositoryPaths: readonly string[],
): string | null {
	const match = `${title}\n${repositoryPaths.join("\n")}`.match(
		/\bOP-\d+\b|#\d+\b/,
	);
	return match?.[0] ?? null;
}

function snapshotOf(row: SessionRow): SessionStateSnapshot {
	return {
		title: row.title,
		customTitle: row.customTitle,
		parentSessionId: row.parentSessionId,
		relationType: row.relationType,
	};
}

export function getCompanyOverview(
	ctx: HostServiceContext,
	options: {
		allAttention?: boolean;
		visit?: (
			row: SessionRow,
			activity: ReturnType<typeof sessionActivity>,
			unread: boolean,
		) => void;
	} = {},
): CompanyOverview {
	const chat = requireChatRuntime(ctx);
	const allRows = chat.db.select().from(chatSessionsLocal).all();
	const projects = chat.db
		.select()
		.from(sessionProjects)
		.orderBy(asc(sessionProjects.createdAt))
		.all();
	const director = activeDirectorRow(chat);

	const repliedIds = unreadReplies(chat);
	const isUnread = (row: SessionRow) =>
		repliedIds.has(row.sessionId) && effectiveStatus(chat, row) === "idle";

	const byProject = new Map<string, SessionRow[]>();
	for (const row of allRows) {
		const key = row.projectId ?? row.scopeId;
		const list = byProject.get(key) ?? [];
		list.push(row);
		byProject.set(key, list);
	}
	const canonical: SessionRow[] = [];
	const runs: SessionRow[] = [];
	for (const group of byProject.values()) {
		const projectId = group[0]?.projectId;
		const leadSessionId = projectId
			? projects.find((project) => project.id === projectId)?.leadSessionId
			: null;
		const { rows } = canonicalizeSessionFamilies(group, {
			leadSessionId,
			allRows: group,
		});
		for (const row of rows) {
			if (row.sessionKind === "agent_run") runs.push(row);
			else canonical.push(row);
		}
	}

	const active = canonical.filter(
		(row) => row.relationType !== "archive" && !row.closedByUser,
	);
	const countable = active.filter((row) => row.sessionKind !== "company_lead");
	const isRunning = (row: SessionRow) =>
		RUNNING_STATUSES.has(effectiveStatus(chat, row).toLowerCase());
	const isWaiting = (row: SessionRow) =>
		WAITING_STATUSES.has(effectiveStatus(chat, row).toLowerCase());

	if (options.visit)
		for (const row of countable)
			options.visit(row, sessionActivity(chat, row), isUnread(row));
	const backgroundTasks = runs.filter(
		(row) =>
			row.relationType !== "archive" &&
			!row.closedByUser &&
			(isRunning(row) || isWaiting(row)),
	).length;
	const running = countable.filter(isRunning).length;
	const waiting = countable.filter(isWaiting).length;
	const unread = countable.filter(isUnread).length;

	const byId = new Map(allRows.map((row) => [row.sessionId, row]));
	const projectSummaries = projects.map((project) => {
		const rows = active.filter((row) => row.projectId === project.id);
		const lead = project.leadSessionId
			? byId.get(project.leadSessionId)
			: undefined;
		const activeLead =
			lead &&
			lead.relationType !== "archive" &&
			!lead.closedByUser &&
			lead.sessionKind === "project_lead"
				? lead
				: undefined;
		let leadStatus: LeadStatus = "unassigned";
		if (activeLead) {
			if (isWaiting(activeLead)) leadStatus = "waiting";
			else if (isRunning(activeLead)) leadStatus = "working";
			else if (isUnread(activeLead)) leadStatus = "report_ready";
			else leadStatus = "idle";
		}
		return {
			id: project.id,
			name: project.name,
			color: project.color,
			iconUrl: project.iconUrl,
			leadSessionId: activeLead?.sessionId ?? null,
			leadWorkspaceId: activeLead?.scopeId ?? null,
			leadStatus,
			runningCount: rows.filter(isRunning).length,
			waitingCount: rows.filter(isWaiting).length,
			unreadCount: rows.filter(isUnread).length,
			sessionCount: rows.length,
		};
	});

	const projectNames = new Map(projects.map((p) => [p.id, p.name]));
	const attention = countable
		.filter((row) => row.sessionKind !== "project_lead")
		.flatMap((row) => {
			const status = isWaiting(row)
				? ("waiting" as const)
				: isUnread(row)
					? ("unread" as const)
					: isRunning(row)
						? ("running" as const)
						: null;
			if (!status) return [];
			const title =
				row.title || resolveSessionTitle(chat.db, row) || row.sessionId;
			return [
				{
					sessionId: row.sessionId,
					workspaceId: row.scopeId,
					projectId: row.projectId,
					projectName: row.projectId
						? (projectNames.get(row.projectId) ?? null)
						: null,
					title,
					status,
					code: extractTicketCode(title, row.repositoryPaths),
					updatedAt: row.updatedAt,
				},
			];
		})
		.sort((a, b) => {
			const rank = { waiting: 0, unread: 1, running: 2 };
			return rank[a.status] - rank[b.status] || b.updatedAt - a.updatedAt;
		})
		.slice(0, options.allAttention ? undefined : MAX_ATTENTION);

	let directorStatus: DirectorStatus = "calm";
	if (director) {
		if (isWaiting(director)) directorStatus = "waiting";
		else if (isRunning(director)) directorStatus = "working";
		else if (effectiveStatus(chat, director) === "starting")
			directorStatus = "thinking";
		else {
			const proposed = chat.db
				.select({ id: companyDirectorPlans.id })
				.from(companyDirectorPlans)
				.where(
					and(
						eq(companyDirectorPlans.sessionId, director.sessionId),
						eq(companyDirectorPlans.status, "proposed"),
					),
				)
				.limit(1)
				.get();
			if (proposed) directorStatus = "plan_ready";
		}
	}

	return {
		stats: { running, waiting, unread, backgroundTasks },
		projects: projectSummaries,
		attention,
		director: {
			pendingRequests:
				chat.db
					.select({ n: count() })
					.from(coordinatorRequests)
					.where(
						and(
							eq(coordinatorRequests.organizationId, ctx.organizationId),
							eq(coordinatorRequests.status, "pending"),
						),
					)
					.get()?.n ?? 0,
			goalsForReview:
				chat.db
					.select({ n: count() })
					.from(companyGoals)
					.where(
						and(
							eq(companyGoals.organizationId, ctx.organizationId),
							eq(companyGoals.status, "active"),
							or(
								lte(companyGoals.dueAt, Date.now()),
								sql`json_extract(${companyGoals.history}, '$[#-1].reason')='scheduled'`,
							),
						),
					)
					.get()?.n ?? 0,
			sessionId: director?.sessionId ?? null,
			workspaceId: director?.scopeId ?? null,
			status: directorStatus,
			runningSince: director
				? sessionActivity(chat, director).runningSince
				: null,
			waitingCount: waiting,
			runningCount: running,
		},
	};
}

export function createCompanyProject(
	ctx: HostServiceContext,
	input: {
		name: string;
		path?: string;
		repositoryPaths?: string[];
	},
): typeof sessionProjects.$inferSelect {
	const chat = requireChatRuntime(ctx);
	const repositoryPaths = input.repositoryPaths ?? [];
	const explicitPath = input.path?.trim();
	const path =
		explicitPath || repositoryPaths[0] || `director-project-${randomUUID()}`;
	const existing = explicitPath
		? chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.path, path))
				.get()
		: (chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.name, input.name))
				.all()
				.find((project) => project.path === path) ??
			chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.name, input.name))
				.get());
	if (existing) return existing;
	const now = Date.now();
	const inferred = inferProjectAppearance(input.name, repositoryPaths);
	const row = {
		id: randomUUID(),
		name: input.name,
		path,
		repositoryPaths,
		icon: inferred.icon,
		iconUrl: findRepoIconDataUrl([path, ...repositoryPaths]),
		leadSessionId: null,
		color: inferred.color,
		createdAt: now,
		updatedAt: now,
	};
	chat.db.insert(sessionProjects).values(row).run();
	return row;
}

export async function assignCompanyProjectLead(
	ctx: HostServiceContext,
	input: { projectId: string; agent?: string; title?: string },
): Promise<{ workspaceId: string; sessionId: string; created: boolean }> {
	const chat = requireChatRuntime(ctx);
	const project = chat.db
		.select()
		.from(sessionProjects)
		.where(eq(sessionProjects.id, input.projectId))
		.get();
	if (!project)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Session project ${input.projectId} not found`,
		});
	if (project.leadSessionId) {
		const existing = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, project.leadSessionId))
			.get();
		if (
			existing?.sessionKind === "project_lead" &&
			existing.relationType !== "archive" &&
			!existing.closedByUser
		) {
			return {
				workspaceId: existing.scopeId,
				sessionId: existing.sessionId,
				created: false,
			};
		}
	}
	const agent = pickLeadChatAgent(ctx, input.agent);
	const createdWorkspace = await createWorkspaceCaller(ctx).createSession({
		name: `lead-${project.name}`.slice(0, 60),
	});
	const workspaceId = createdWorkspace.workspace.id;
	const created = await createChatSessionInWorkspace(ctx, {
		workspaceId,
		agent,
		projectId: project.id,
		repositoryPaths: project.repositoryPaths,
		sessionKind: "project_lead",
		title: input.title ?? `Project lead — ${project.name}`,
	});
	chat.db
		.update(sessionProjects)
		.set({ leadSessionId: created.sessionId, updatedAt: Date.now() })
		.where(eq(sessionProjects.id, input.projectId))
		.run();
	return { workspaceId, sessionId: created.sessionId, created: true };
}

export async function messageCompanyProjectLead(
	ctx: HostServiceContext,
	input: { projectId: string; prompt: string },
): Promise<{
	sessionId: string;
	workspaceId: string;
	itemId: string;
	queued: boolean;
}> {
	const chat = requireChatRuntime(ctx);
	const lead = await assignCompanyProjectLead(ctx, {
		projectId: input.projectId,
	});
	const target = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, lead.sessionId))
		.get();
	if (!target)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Lead session ${lead.sessionId} not found`,
		});
	const live = chat.live.get(lead.sessionId);
	if (!live || live.state.status === "dead") {
		const restarted = await restartStoppedChat(ctx, target);
		if (!restarted && !live)
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: `Project lead ${lead.sessionId} has no saved history to resume`,
			});
	}
	const result = chat.commands.prompt({
		commandId: randomUUID(),
		sessionId: lead.sessionId,
		clientId: randomUUID(),
		content: [{ type: "text", text: input.prompt }],
	});
	return {
		sessionId: lead.sessionId,
		workspaceId: lead.workspaceId,
		itemId: result.itemId,
		queued: result.queued,
	};
}

function wouldCreateCycle(
	byId: ReadonlyMap<string, SessionRow>,
	sessionId: string,
	parentId: string | null,
): boolean {
	const visited = new Set([sessionId]);
	let current = parentId;
	while (current) {
		if (visited.has(current)) return true;
		visited.add(current);
		current = byId.get(current)?.parentSessionId ?? null;
	}
	return false;
}

type SessionMoveInput = {
	sessionIds: string[];
	targetProjectId?: string | null;
	parentSessionId?: string | null;
};

type ChangeRecorder = {
	changeSetId: string;
	record(
		sessionId: string,
		sessionTitle: string | null,
		action: "reparent" | "archive",
		before: SessionStateSnapshot,
		after: SessionStateSnapshot,
		projectMove?: { fromProjectId: string | null; toProjectId: string | null },
	): void;
};

function validateSessionMove(
	ctx: HostServiceContext,
	input: SessionMoveInput,
): {
	byId: Map<string, SessionRow>;
	targetProject?: typeof sessionProjects.$inferSelect;
} {
	const chat = requireChatRuntime(ctx);
	const allRows = chat.db.select().from(chatSessionsLocal).all();
	const byId = new Map(allRows.map((row) => [row.sessionId, row]));
	const targetProject =
		input.targetProjectId !== undefined && input.targetProjectId !== null
			? chat.db
					.select()
					.from(sessionProjects)
					.where(eq(sessionProjects.id, input.targetProjectId))
					.get()
			: undefined;
	if (input.targetProjectId && !targetProject)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Session project ${input.targetProjectId} not found`,
		});

	for (const sessionId of input.sessionIds) {
		const row = byId.get(sessionId);
		if (!row)
			throw new TRPCError({
				code: "NOT_FOUND",
				message: `Session ${sessionId} not found`,
			});
		if (row.sessionKind === "company_lead")
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "The company director cannot be moved",
			});
		if (row.sessionKind === "project_lead") {
			if (
				input.targetProjectId !== undefined &&
				input.targetProjectId !== row.projectId
			)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "A project lead cannot be moved to another project",
				});
			if (input.parentSessionId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "A project lead cannot be nested under another session",
				});
		}
		if (input.parentSessionId) {
			const parent = byId.get(input.parentSessionId);
			if (!parent)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: `Parent session ${input.parentSessionId} not found`,
				});
			if (parent.sessionKind === "company_lead")
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Sessions cannot be nested under the company director",
				});
			const targetProjectId =
				input.targetProjectId !== undefined
					? input.targetProjectId
					: row.projectId;
			if (parent.projectId !== targetProjectId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Parent session must belong to the same project (parent=${parent.projectId}, target=${targetProjectId})`,
				});
			if (wouldCreateCycle(byId, sessionId, input.parentSessionId))
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Moving ${sessionId} under ${input.parentSessionId} would create a cycle`,
				});
		}
	}
	return targetProject ? { byId, targetProject } : { byId };
}

function ensureChangeSet(
	ctx: HostServiceContext,
	projectId: string | null,
	summary: string,
): ChangeRecorder {
	const chat = requireChatRuntime(ctx);
	const resolvedProjectId =
		projectId ??
		chat.db
			.select({ id: sessionProjects.id })
			.from(sessionProjects)
			.orderBy(asc(sessionProjects.createdAt))
			.limit(1)
			.get()?.id;
	if (!resolvedProjectId)
		throw new TRPCError({
			code: "BAD_REQUEST",
			message:
				"Create a session project first so session changes can be recorded for undo",
		});
	const changeSetId = randomUUID();
	chat.db
		.insert(sessionChangeSets)
		.values({
			id: changeSetId,
			projectId: resolvedProjectId,
			actor: "lead",
			summary,
			createdAt: Date.now(),
			undoneAt: null,
		})
		.run();
	return {
		changeSetId,
		record(sessionId, sessionTitle, action, before, after, projectMove) {
			chat.db
				.insert(sessionChangeItems)
				.values({
					id: randomUUID(),
					changeSetId,
					sessionId,
					sessionTitleSnapshot: sessionTitle ?? sessionId,
					action,
					reason: summary,
					reasonCode: "director_plan",
					reasonParamsJson: projectMove ? JSON.stringify(projectMove) : null,
					beforeJson: JSON.stringify(before),
					afterJson: JSON.stringify(after),
					undoneAt: null,
				})
				.run();
		},
	};
}

export async function moveCompanySessions(
	ctx: HostServiceContext,
	input: SessionMoveInput,
	recorder?: ChangeRecorder,
): Promise<{ updated: string[]; changeSetId: string | null }> {
	const chat = requireChatRuntime(ctx);
	const { byId, targetProject } = validateSessionMove(ctx, input);
	const changeSetProjectId =
		input.targetProjectId ??
		byId.get(input.sessionIds[0] ?? "")?.projectId ??
		null;
	const changeSet =
		recorder ??
		ensureChangeSet(
			ctx,
			changeSetProjectId,
			`Moved ${input.sessionIds.length} session${input.sessionIds.length === 1 ? "" : "s"}`,
		);
	const now = Date.now();
	const updated: string[] = [];
	for (const sessionId of input.sessionIds) {
		const row = byId.get(sessionId);
		if (!row) continue;
		const before = snapshotOf(row);
		const updates: Partial<typeof chatSessionsLocal.$inferInsert> = {
			updatedAt: now,
		};
		if (input.targetProjectId !== undefined) {
			updates.projectId = input.targetProjectId;
			if (
				targetProject &&
				row.repositoryPaths.length === 0 &&
				targetProject.repositoryPaths.length > 0
			) {
				updates.repositoryPaths = targetProject.repositoryPaths;
			}
		}
		if (input.parentSessionId !== undefined) {
			updates.parentSessionId = input.parentSessionId;
			if (row.relationType !== "archive") {
				updates.relationType = input.parentSessionId ? "subagent" : "root";
			}
		}
		chat.db
			.update(chatSessionsLocal)
			.set(updates)
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.run();
		const next = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.get();
		changeSet.record(
			sessionId,
			resolveSessionTitle(chat.db, row),
			"reparent",
			before,
			next ? snapshotOf(next) : before,
			{
				fromProjectId: row.projectId,
				toProjectId: next?.projectId ?? row.projectId,
			},
		);
		updated.push(sessionId);
	}
	return { updated, changeSetId: changeSet.changeSetId };
}

function validateSessionArchive(
	ctx: HostServiceContext,
	sessionIds: readonly string[],
): Map<string, SessionRow> {
	const chat = requireChatRuntime(ctx);
	const allRows = chat.db.select().from(chatSessionsLocal).all();
	const byId = new Map(allRows.map((row) => [row.sessionId, row]));
	for (const sessionId of sessionIds) {
		const row = byId.get(sessionId);
		if (!row)
			throw new TRPCError({
				code: "NOT_FOUND",
				message: `Session ${sessionId} not found`,
			});
		if (
			row.sessionKind === "company_lead" ||
			row.sessionKind === "project_lead"
		)
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "Lead sessions cannot be archived by the company director",
			});
	}
	return byId;
}

export async function archiveCompanySessions(
	ctx: HostServiceContext,
	input: { sessionIds: string[] },
	recorder?: ChangeRecorder,
): Promise<{ archived: string[]; changeSetId: string | null }> {
	const chat = requireChatRuntime(ctx);
	const byId = validateSessionArchive(ctx, input.sessionIds);
	for (const sessionId of input.sessionIds) {
		if (chat.live.get(sessionId) !== null) {
			await chat.commands.closeSession({
				sessionId,
				userClosed: true,
			});
		}
	}
	const changeSet =
		recorder ??
		ensureChangeSet(
			ctx,
			byId.get(input.sessionIds[0] ?? "")?.projectId ?? null,
			`Archived ${input.sessionIds.length} session${input.sessionIds.length === 1 ? "" : "s"}`,
		);
	const now = Date.now();
	const archived: string[] = [];
	for (const sessionId of input.sessionIds) {
		const row = byId.get(sessionId);
		if (!row) continue;
		const before = snapshotOf(row);
		chat.db
			.update(chatSessionsLocal)
			.set({ relationType: "archive", parentSessionId: null, updatedAt: now })
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.run();
		changeSet.record(
			sessionId,
			resolveSessionTitle(chat.db, row),
			"archive",
			before,
			{ ...before, relationType: "archive", parentSessionId: null },
		);
		archived.push(sessionId);
	}
	return { archived, changeSetId: changeSet.changeSetId };
}

export function readCompanySession(
	ctx: HostServiceContext,
	input: { sessionId: string; limit?: number },
) {
	const chat = requireChatRuntime(ctx);
	const limit = Math.min(Math.max(input.limit ?? 12, 1), 50);
	const row = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, input.sessionId))
		.get();
	if (!row)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Session ${input.sessionId} not found`,
		});
	const live = chat.live.get(row.sessionId);
	const journalRows = chat.db
		.select({
			seq: chatJournal.seq,
			ts: chatJournal.ts,
			eventJson: chatJournal.eventJson,
		})
		.from(chatJournal)
		.where(
			and(
				eq(chatJournal.sessionId, row.sessionId),
				eq(chatJournal.epoch, row.epoch),
			),
		)
		.orderBy(desc(chatJournal.seq))
		.limit(limit * 3)
		.all();
	const messages: Array<{
		seq: number;
		ts: number;
		role: "user" | "assistant";
		text: string;
	}> = [];
	let lastError: string | null = null;
	for (const entry of journalRows) {
		if (messages.length >= limit && lastError) break;
		try {
			const event = JSON.parse(entry.eventJson) as {
				type?: string;
				item?: {
					kind?: string;
					text?: string;
					content?: Array<{ type?: string; text?: string; hidden?: boolean }>;
				};
				turn?: { error?: { message?: string } | null };
			};
			if (event.type === "turn" && event.turn?.error?.message) {
				lastError = event.turn.error.message;
				continue;
			}
			const text =
				typeof event.item?.text === "string"
					? event.item.text
					: (event.item?.content
							?.filter((part) => part.type === "text" && !part.hidden)
							.map((part) => part.text ?? "")
							.join("\n") ?? "");
			if (
				event.type === "item" &&
				(event.item?.kind === "user_message" ||
					event.item?.kind === "agent_message") &&
				text.trim()
			) {
				if (messages.length < limit) {
					messages.push({
						seq: entry.seq,
						ts: entry.ts,
						role: event.item.kind === "user_message" ? "user" : "assistant",
						text: text.slice(0, MAX_READ_MESSAGE_CHARS),
					});
				}
			}
		} catch {}
	}
	messages.reverse();
	return {
		sessionId: row.sessionId,
		workspaceId: row.scopeId,
		projectId: row.projectId,
		title: resolveSessionTitle(chat.db, row),
		status: live?.state.status ?? row.status,
		live: live !== null && live.state.status !== "dead",
		harness: row.harness,
		updatedAt: row.updatedAt,
		lastError,
		messages,
	};
}

function appendDirectorNotice(
	ctx: HostServiceContext,
	sessionId: string,
	text: string,
	extra: { changeSetId?: string; companyDirectorPlanId?: string } = {},
): void {
	const chat = requireChatRuntime(ctx);
	const atMs = Date.now();
	chat.journal.append(sessionId, {
		type: "item",
		turnId: `company-director-${randomUUID()}`,
		item: {
			id: randomUUID(),
			kind: "notice",
			noticeKind: "info",
			startedAtMs: atMs,
			completedAtMs: atMs,
			text,
			...extra,
		},
	});
	chat.journal.announce(sessionId);
}

export function proposeDirectorPlan(
	ctx: HostServiceContext,
	input: { title: string; summary: string; operations: unknown },
): { planId: string; status: "proposed"; message: string } {
	const chat = requireChatRuntime(ctx);
	const operations = directorOperationsSchema.parse(input.operations);
	const director = activeDirectorRow(chat);
	if (!director)
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "No active company director session on this host",
		});
	const now = Date.now();
	const planId = randomUUID();
	chat.db
		.insert(companyDirectorPlans)
		.values({
			id: planId,
			sessionId: director.sessionId,
			title: input.title.trim(),
			summary: input.summary.trim(),
			operationsJson: JSON.stringify(operations),
			status: "proposed",
			changeSetId: null,
			createdAt: now,
			updatedAt: now,
		})
		.run();
	appendDirectorNotice(ctx, director.sessionId, input.summary.trim(), {
		companyDirectorPlanId: planId,
	});
	return {
		planId,
		status: "proposed",
		message:
			"План показан пользователю карточкой с кнопками Применить/Отменить. Не применяй сам, пока пользователь не подтвердит.",
	};
}

function requirePlan(
	ctx: HostServiceContext,
	planId: string,
): CompanyDirectorPlanRow {
	const plan = requireChatRuntime(ctx)
		.db.select()
		.from(companyDirectorPlans)
		.where(eq(companyDirectorPlans.id, planId))
		.get();
	if (!plan)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Company director plan ${planId} not found`,
		});
	return plan;
}

function parsePlanOperations(
	plan: CompanyDirectorPlanRow,
): DirectorOperation[] {
	return directorOperationsSchema.parse(JSON.parse(plan.operationsJson));
}

export function getDirectorPlan(ctx: HostServiceContext, planId: string) {
	const plan = requireChatRuntime(ctx)
		.db.select()
		.from(companyDirectorPlans)
		.where(eq(companyDirectorPlans.id, planId))
		.get();
	if (!plan) return null;
	return {
		id: plan.id,
		title: plan.title,
		summary: plan.summary,
		status: plan.status,
		operations: parsePlanOperations(plan).map(toOperationView),
		changeSetId: plan.changeSetId,
		createdAt: plan.createdAt,
	};
}

export async function applyDirectorPlan(
	ctx: HostServiceContext,
	planId: string,
): Promise<{ changeSetId: string; applied: number }> {
	const chat = requireChatRuntime(ctx);
	const plan = requirePlan(ctx, planId);
	if (plan.status === "applied" && plan.changeSetId) {
		return { changeSetId: plan.changeSetId, applied: 0 };
	}
	if (plan.status !== "proposed") {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `Plan is ${plan.status} and cannot be applied`,
		});
	}
	const operations = parsePlanOperations(plan);
	for (const op of operations) {
		if (op.kind === "move_sessions") validateSessionMove(ctx, op);
		if (op.kind === "archive_sessions")
			validateSessionArchive(ctx, op.sessionIds);
	}

	let recorder: ChangeRecorder | null = null;
	const ensureRecorder = (projectId: string | null): ChangeRecorder => {
		recorder ??= ensureChangeSet(ctx, projectId, plan.summary);
		return recorder;
	};

	let applied = 0;
	for (const op of operations) {
		if (op.kind === "create_project") {
			const project = createCompanyProject(ctx, {
				name: op.name,
				...(op.path ? { path: op.path } : {}),
				repositoryPaths: op.repositoryPaths,
			});
			ensureRecorder(project.id);
			applied++;
		} else if (op.kind === "assign_lead") {
			await assignCompanyProjectLead(ctx, {
				projectId: op.projectId,
				...(op.agent ? { agent: op.agent } : {}),
				...(op.title ? { title: op.title } : {}),
			});
			applied++;
		} else if (op.kind === "move_sessions") {
			const { byId } = validateSessionMove(ctx, op);
			const projectId =
				op.targetProjectId ??
				byId.get(op.sessionIds[0] ?? "")?.projectId ??
				null;
			await moveCompanySessions(ctx, op, ensureRecorder(projectId));
			applied += op.sessionIds.length;
		} else if (op.kind === "archive_sessions") {
			const byId = validateSessionArchive(ctx, op.sessionIds);
			const projectId = byId.get(op.sessionIds[0] ?? "")?.projectId ?? null;
			await archiveCompanySessions(
				ctx,
				{ sessionIds: op.sessionIds },
				ensureRecorder(projectId),
			);
			applied += op.sessionIds.length;
		} else if (op.kind === "message_lead") {
			await messageCompanyProjectLead(ctx, {
				projectId: op.projectId,
				prompt: op.prompt,
			});
			applied++;
		}
	}
	const changeSetId = ensureRecorder(null).changeSetId;
	chat.db
		.update(companyDirectorPlans)
		.set({ status: "applied", changeSetId, updatedAt: Date.now() })
		.where(eq(companyDirectorPlans.id, planId))
		.run();
	appendDirectorNotice(ctx, plan.sessionId, `План «${plan.title}» применён.`, {
		changeSetId,
		companyDirectorPlanId: planId,
	});
	return { changeSetId, applied };
}

export function dismissDirectorPlan(
	ctx: HostServiceContext,
	planId: string,
): { ok: true } {
	const chat = requireChatRuntime(ctx);
	const plan = requirePlan(ctx, planId);
	if (plan.status === "applied") {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "An applied plan cannot be dismissed; undo it instead",
		});
	}
	chat.db
		.update(companyDirectorPlans)
		.set({ status: "dismissed", updatedAt: Date.now() })
		.where(eq(companyDirectorPlans.id, planId))
		.run();
	return { ok: true };
}

export function undoDirectorPlan(
	ctx: HostServiceContext,
	planId: string,
): { ok: boolean; conflicts: Array<{ message: string }> } {
	const chat = requireChatRuntime(ctx);
	const plan = requirePlan(ctx, planId);
	if (!plan.changeSetId) {
		return {
			ok: false,
			conflicts: [{ message: "Plan has not been applied" }],
		};
	}
	const items = chat.db
		.select()
		.from(sessionChangeItems)
		.where(eq(sessionChangeItems.changeSetId, plan.changeSetId))
		.all();
	const undone = undoSessionChangeSet(ctx, plan.changeSetId);
	const undoneSet = new Set(undone.undoneItemIds);
	const conflicts = undone.conflicts.map((conflict) => ({
		message: conflict.message,
	}));
	for (const item of items) {
		if (!undoneSet.has(item.id) || !item.reasonParamsJson) continue;
		const params = JSON.parse(item.reasonParamsJson) as {
			fromProjectId?: string | null;
			toProjectId?: string | null;
		};
		if (!("fromProjectId" in params) || !("toProjectId" in params)) continue;
		const current = chat.db
			.select({ projectId: chatSessionsLocal.projectId })
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, item.sessionId))
			.get();
		if (current?.projectId !== params.toProjectId) {
			conflicts.push({
				message: `Session ${item.sessionId} changed project after this plan; project restore skipped`,
			});
			continue;
		}
		chat.db
			.update(chatSessionsLocal)
			.set({ projectId: params.fromProjectId ?? null, updatedAt: Date.now() })
			.where(eq(chatSessionsLocal.sessionId, item.sessionId))
			.run();
	}
	if (conflicts.length === 0) {
		chat.db
			.update(companyDirectorPlans)
			.set({ status: "undone", updatedAt: Date.now() })
			.where(eq(companyDirectorPlans.id, planId))
			.run();
		appendDirectorNotice(ctx, plan.sessionId, `План «${plan.title}» отменён.`, {
			companyDirectorPlanId: planId,
		});
	}
	return { ok: conflicts.length === 0, conflicts };
}
