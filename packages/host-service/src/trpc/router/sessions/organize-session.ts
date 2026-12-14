import {
	canonicalizeSessionFamilies,
	chatJournal,
	chatSessionsLocal,
	computeHasUserMessagesForStubCandidates,
	sessionProjects,
} from "@superset/chat-runtime";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { protectedProcedure, queryProcedure } from "../../index";
import { sessionActivity } from "./session-activity";
import { requireChatRuntime, requireChatSession } from "./session-service";
import { resolveSessionTitle } from "./session-title";

type SessionRow = typeof chatSessionsLocal.$inferSelect;

function conversationFamilyIds(
	rows: readonly SessionRow[],
	session: SessionRow,
): Set<string> {
	const nativeIds = new Set(
		[session.harnessSessionId].filter((id): id is string => Boolean(id)),
	);
	const family = new Set([session.sessionId]);
	let changed = true;
	while (changed) {
		changed = false;
		for (const row of rows) {
			if (family.has(row.sessionId)) continue;
			if (
				(row.harnessSessionId && nativeIds.has(row.harnessSessionId)) ||
				(row.parentSessionId && family.has(row.parentSessionId))
			) {
				family.add(row.sessionId);
				if (row.harnessSessionId) nativeIds.add(row.harnessSessionId);
				changed = true;
			}
		}
	}
	return family;
}

function ownerDialogId(
	run: SessionRow,
	byId: ReadonlyMap<string, SessionRow>,
	dialogIds: ReadonlySet<string>,
	nativeToDialog: ReadonlyMap<string, string>,
): string | null {
	const visited = new Set<string>([run.sessionId]);
	let current: SessionRow | undefined = run;
	while (current) {
		if (current.sessionKind === "dialog") {
			return (
				(current.harnessSessionId &&
					nativeToDialog.get(current.harnessSessionId)) ||
				(dialogIds.has(current.sessionId) ? current.sessionId : null)
			);
		}
		if (current.harnessSessionId) {
			const mapped = nativeToDialog.get(current.harnessSessionId);
			if (mapped) return mapped;
		}
		const parentId: string | null = current.parentSessionId;
		if (!parentId || visited.has(parentId)) return null;
		visited.add(parentId);
		current = byId.get(parentId);
	}
	return null;
}

export const listSessionsByProject = queryProcedure
	.input(
		z.object({
			projectId: z.string().min(1),
			includeUnassigned: z.boolean().optional(),
			includeRuns: z.boolean().optional(),
		}),
	)
	.query(({ ctx, input }) => {
		const chat = requireChatRuntime(ctx);
		const project = chat.db
			.select({ leadSessionId: sessionProjects.leadSessionId })
			.from(sessionProjects)
			.where(eq(sessionProjects.id, input.projectId))
			.get();
		const scopeFilter = input.includeUnassigned
			? or(
					eq(chatSessionsLocal.projectId, input.projectId),
					isNull(chatSessionsLocal.projectId),
				)
			: eq(chatSessionsLocal.projectId, input.projectId);
		const visibleFilter = input.includeRuns
			? scopeFilter
			: and(
					scopeFilter,
					project?.leadSessionId
						? or(
								eq(chatSessionsLocal.sessionKind, "dialog"),
								eq(chatSessionsLocal.sessionId, project.leadSessionId),
							)
						: eq(chatSessionsLocal.sessionKind, "dialog"),
				);
		const rows = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(visibleFilter)
			.all();
		const projectRows = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.projectId, input.projectId))
			.all();
		const dialogIds = new Set(
			projectRows
				.filter((row) => row.sessionKind === "dialog")
				.map((row) => row.sessionId),
		);
		const byId = new Map(projectRows.map((row) => [row.sessionId, row]));
		const nativeToDialog = new Map<string, string>();
		for (const row of projectRows) {
			if (row.sessionKind === "dialog" && row.harnessSessionId)
				nativeToDialog.set(row.harnessSessionId, row.sessionId);
		}
		const runCounts = new Map<string, number>();
		for (const row of projectRows) {
			if (row.sessionKind !== "agent_run") continue;
			const owner = ownerDialogId(row, byId, dialogIds, nativeToDialog);
			if (owner) runCounts.set(owner, (runCounts.get(owner) ?? 0) + 1);
		}
		const { rows: visibleRows, membersByCanonicalId } =
			canonicalizeSessionFamilies(rows, {
				leadSessionId: project?.leadSessionId,
				allRows: projectRows,
			});
		const stubUserMessageFlags = computeHasUserMessagesForStubCandidates(
			chat.db,
			visibleRows,
		);
		return visibleRows.map((row, index) => {
			const members = membersByCanonicalId.get(row.sessionId) ?? [row];
			const title =
				resolveSessionTitle(chat.db, row) ??
				members
					.map((member) => resolveSessionTitle(chat.db, member))
					.find((value): value is string => Boolean(value)) ??
				null;
			return {
				...row,
				...sessionActivity(chat, row),
				familySessionIds: members.map((member) => member.sessionId),
				title,
				runCount: members.reduce(
					(sum, member) => sum + (runCounts.get(member.sessionId) ?? 0),
					0,
				),
				hasUserMessages: stubUserMessageFlags[index],
			};
		});
	});

export const listRuns = queryProcedure
	.input(
		z.object({
			workspaceId: z.string().uuid(),
			sessionId: z.string().min(1),
		}),
	)
	.query(({ ctx, input }) => {
		const { chat, session } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		const workspaceRows = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.scopeId, input.workspaceId))
			.all();
		const family = conversationFamilyIds(workspaceRows, session);
		const dialogIds = new Set(
			workspaceRows
				.filter((row) => row.sessionKind === "dialog")
				.map((row) => row.sessionId),
		);
		const byId = new Map(workspaceRows.map((row) => [row.sessionId, row]));
		const nativeToDialog = new Map<string, string>();
		for (const row of workspaceRows) {
			if (row.sessionKind === "dialog" && row.harnessSessionId)
				nativeToDialog.set(row.harnessSessionId, row.sessionId);
		}
		const runs = workspaceRows
			.filter(
				(row) =>
					row.sessionKind === "agent_run" &&
					ownerDialogId(row, byId, dialogIds, nativeToDialog) !== null &&
					family.has(ownerDialogId(row, byId, dialogIds, nativeToDialog) ?? ""),
			)
			.sort((a, b) => a.updatedAt - b.updatedAt)
			.map((row) => {
				const stats = chat.db
					.select({
						count: sql<number>`count(*)`,
						lastText: sql<
							string | null
						>`(SELECT event_json FROM chat_journal WHERE session_id = ${row.sessionId} ORDER BY seq DESC LIMIT 1)`,
					})
					.from(chatJournal)
					.where(eq(chatJournal.sessionId, row.sessionId))
					.get();
				let preview = "";
				if (stats?.lastText) {
					try {
						const ev = JSON.parse(stats.lastText) as {
							item?: { text?: string };
							session?: { status?: string };
						};
						preview =
							ev.item?.text?.replace(/\s+/g, " ").trim().slice(0, 140) ??
							ev.session?.status ??
							"";
					} catch {
						preview = "";
					}
				}
				return {
					sessionId: row.sessionId,
					title: resolveSessionTitle(chat.db, row) ?? "Subagent run",
					relationType: row.relationType,
					status: row.status,
					updatedAt: row.updatedAt,
					eventCount: stats?.count ?? 0,
					preview,
				};
			});
		return runs;
	});

export const organizeSession = protectedProcedure
	.input(
		z.object({
			workspaceId: z.string().uuid(),
			sessionId: z.string().min(1),
			projectId: z.string().min(1).nullable().optional(),
			parentSessionId: z.string().min(1).nullable().optional(),
			repositoryPaths: z.array(z.string().min(1)).optional(),
			title: z.string().trim().min(1).nullable().optional(),
			sessionKind: z.enum(["dialog", "agent_run"]).optional(),
			archived: z.boolean().optional(),
			continuationFromSessionId: z.string().min(1).optional(),
			notice: z.string().min(1).optional(),
			sourceNotice: z.string().min(1).optional(),
		}),
	)
	.mutation(async ({ ctx, input }) => {
		const { chat, session } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		if (input.archived === true && chat.live.get(input.sessionId) !== null) {
			await chat.commands.closeSession({
				sessionId: input.sessionId,
				userClosed: true,
			});
		}
		if (session.sessionKind === "project_lead") {
			if (input.sessionKind !== undefined || input.continuationFromSessionId) {
				throw new Error("A project lead's kind cannot be changed");
			}
			if (input.parentSessionId) {
				throw new Error(
					"A project lead cannot be nested under another session",
				);
			}
			if (
				input.projectId !== undefined &&
				input.projectId !== session.projectId
			) {
				throw new Error("A project lead cannot be moved to another project");
			}
		}
		if (session.sessionKind === "company_lead") {
			if (input.sessionKind !== undefined || input.continuationFromSessionId) {
				throw new Error("The company director's kind cannot be changed");
			}
			if (input.parentSessionId) {
				throw new Error(
					"The company director cannot be nested under a session",
				);
			}
			if (input.projectId) {
				throw new Error("The company director stands above projects");
			}
		}
		const updates: Partial<typeof chatSessionsLocal.$inferInsert> = {};
		if (input.archived === true) {
			updates.relationType = "archive";
			updates.parentSessionId = null;
		} else if (input.archived === false && session.relationType === "archive") {
			updates.relationType = session.parentSessionId ? "subagent" : "root";
		}
		if (input.sessionKind !== undefined)
			updates.sessionKind = input.sessionKind;
		if (input.continuationFromSessionId) {
			if (input.continuationFromSessionId === input.sessionId)
				throw new Error("A session cannot continue from itself");
			const source = chat.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, input.continuationFromSessionId))
				.get();
			if (!source) throw new Error("Source session not found");
			updates.parentSessionId = source.sessionId;
			updates.relationType = "continuation";
			updates.sessionKind = "dialog";
			if (input.projectId === undefined) updates.projectId = source.projectId;
			if (input.repositoryPaths === undefined)
				updates.repositoryPaths = source.repositoryPaths;
		}
		if (input.title !== undefined) {
			updates.title = input.title;
			updates.customTitle = input.title;
		}
		if (input.projectId !== undefined) updates.projectId = input.projectId;
		if (input.repositoryPaths !== undefined)
			updates.repositoryPaths = input.repositoryPaths;
		if (input.parentSessionId !== undefined) {
			if (input.parentSessionId === input.sessionId)
				throw new Error("A session cannot nest under itself");
			if (input.parentSessionId) {
				const parent = chat.db
					.select({
						projectId: chatSessionsLocal.projectId,
						parentSessionId: chatSessionsLocal.parentSessionId,
					})
					.from(chatSessionsLocal)
					.where(eq(chatSessionsLocal.sessionId, input.parentSessionId))
					.get();
				if (!parent) throw new Error("Parent session not found");
				const projectId =
					input.projectId !== undefined ? input.projectId : session.projectId;
				if (parent.projectId !== projectId)
					throw new Error(
						`Parent session must belong to the same project (parent=${parent.projectId}, target=${projectId})`,
					);
				const visited = new Set([input.sessionId]);
				let currentId: string | null = parent.parentSessionId;
				while (currentId) {
					if (visited.has(currentId))
						throw new Error("Session hierarchy cannot contain a cycle");
					visited.add(currentId);
					currentId =
						chat.commands.getSession({ sessionId: currentId }).session
							?.parentSessionId ?? null;
				}
				updates.parentSessionId = input.parentSessionId;
				if (input.archived !== true) updates.relationType = "subagent";
				if (input.sessionKind === undefined && session.sourceAgentId)
					updates.sessionKind = "agent_run";
			} else {
				updates.parentSessionId = null;
				if (input.archived !== true) updates.relationType = "root";
			}
		}
		chat.db
			.update(chatSessionsLocal)
			.set(updates)
			.where(eq(chatSessionsLocal.sessionId, input.sessionId))
			.run();
		if (input.title !== undefined) {
			chat.journal.forget(input.sessionId);
			if (input.title !== null && input.title !== session.title) {
				chat.journal.append(input.sessionId, {
					type: "session",
					session: {
						status: session.status,
						harness: session.harness,
						title: input.title,
						...(session.harnessSessionId
							? { harnessSessionId: session.harnessSessionId }
							: {}),
					},
				});
			}
		}
		const appendNotice = (sessionId: string, text: string) => {
			const now = Date.now();
			chat.journal.append(sessionId, {
				type: "item",
				turnId: `config-${crypto.randomUUID()}`,
				item: {
					id: crypto.randomUUID(),
					kind: "notice",
					noticeKind: "config_change",
					startedAtMs: now,
					completedAtMs: now,
					text,
				},
			});
			chat.journal.announce(sessionId);
		};
		if (input.notice) appendNotice(input.sessionId, input.notice);
		if (input.sourceNotice && input.continuationFromSessionId)
			appendNotice(input.continuationFromSessionId, input.sourceNotice);
		return { sessionId: input.sessionId, updated: true };
	});
