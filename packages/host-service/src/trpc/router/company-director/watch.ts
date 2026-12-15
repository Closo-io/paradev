import { randomUUID } from "node:crypto";
import {
	type CompanyGoalRow,
	chatSessionsLocal,
	companyGoals,
	coordinatorRequests,
} from "@superset/chat-runtime";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import type { HostServiceContext } from "../../../types";
import { requireChatRuntime } from "../sessions/session-service";
import {
	type CompanyOverview,
	getCompanyOverview,
} from "./company-director-service";

import { wakeIfDue } from "./schedule";

const title = z.string().trim().min(1).max(200);
const note = z.string().trim().min(1).max(1200);
const cadence = z.enum(["daily", "weekly", "monthly"]);
const settings = z
	.object({
		title,
		cadence,
		projectId: z.string().min(1).nullable(),
		dueAt: z.number().int().positive().max(8640000000000000).nullable(),
	})
	.strict();
export const requestInput = z.object({ title, outcome: note }).strict();
export const goalInput = z.discriminatedUnion("action", [
	settings.extend({ action: z.literal("create") }),
	settings.extend({ action: z.literal("edit"), id: z.string().min(1) }),
	z
		.object({
			action: z.literal("accept"),
			id: z.string().min(1),
			cadence: cadence.default("weekly"),
			reply: note.optional(),
		})
		.strict(),
	z
		.object({ action: z.literal("return"), id: z.string().min(1), reply: note })
		.strict(),
	z
		.object({
			action: z.enum(["review", "pause", "resume", "complete"]),
			id: z.string().min(1),
			note: note.optional(),
			reply: note.optional(),
		})
		.strict(),
]);

type Goal = CompanyGoalRow;
type Check = Goal["history"][number];

// Use the same canonical families as the sidebar. No transcript is exported
// until the Coordinator explicitly asks to read a selected chat.
export function inspectWorkflow(ctx: HostServiceContext, raw: unknown) {
	const input = z
		.object({
			projectId: z.string().min(1).optional(),
			query: z.string().trim().max(200).optional(),
			state: z
				.enum([
					"all",
					"waiting",
					"running",
					"unread",
					"idle",
					"failed",
					"quiet",
				])
				.default("all"),
			quietMinutes: z.number().int().min(1).max(43200).default(60),
			offset: z.number().int().min(0).default(0),
			limit: z.number().int().min(1).max(50).default(20),
		})
		.strict()
		.parse(raw ?? {});
	const now = Date.now();
	const sessions: Array<{
		sessionId: string;
		projectId: string | null;
		parentSessionId: string | null;
		title: string | null;
		role: string;
		status: string;
		updatedAt: number;
		runningSince: number | null;
		quiet: boolean;
		unread: boolean;
	}> = [];
	const overview = getCompanyOverview(ctx, {
		visit(row, activity, unread) {
			if (input.projectId && row.projectId !== input.projectId) return;
			if (
				input.query &&
				![row.customTitle ?? row.title ?? "", row.sessionId]
					.join(" ")
					.toLowerCase()
					.includes(input.query.toLowerCase())
			)
				return;
			const waiting = [
				"waiting",
				"needs_input",
				"awaiting_input",
				"permission",
				"paused",
			].includes(activity.status);
			const running = ["running", "starting", "in_progress"].includes(
				activity.status,
			);
			const quiet =
				running && now - row.updatedAt >= input.quietMinutes * 60000;
			const status = waiting
				? "waiting"
				: running
					? "running"
					: activity.status === "dead"
						? "failed"
						: unread
							? "unread"
							: activity.status;
			if (
				input.state !== "all" &&
				!(input.state === "quiet" ? quiet : input.state === status)
			)
				return;
			sessions.push({
				sessionId: row.sessionId,
				projectId: row.projectId,
				parentSessionId: row.parentSessionId,
				title: row.customTitle ?? row.title,
				role: row.sessionKind,
				status,
				updatedAt: row.updatedAt,
				runningSince: activity.runningSince,
				quiet,
				unread,
			});
		},
	});
	sessions.sort(
		(a, b) =>
			a.updatedAt - b.updatedAt || a.sessionId.localeCompare(b.sessionId),
	);
	return {
		asOf: now,
		total: sessions.length,
		offset: input.offset,
		unassignedLeads: overview.projects
			.filter(
				(p) =>
					!p.leadSessionId && (!input.projectId || p.id === input.projectId),
			)
			.map((p) => ({ id: p.id, name: p.name })),
		sessions: sessions.slice(input.offset, input.offset + input.limit),
	};
}

export function nextReview(
	now: number,
	frequency: Goal["cadence"],
	due: number | null,
	anchor = now,
) {
	const d = new Date(now);
	if (frequency === "monthly") {
		d.setUTCMonth(d.getUTCMonth() + 2, 0);
		d.setUTCDate(Math.min(d.getUTCDate(), new Date(anchor).getUTCDate()));
	} else d.setUTCDate(d.getUTCDate() + (frequency === "daily" ? 1 : 7));
	return due != null && due > now ? Math.min(d.getTime(), due) : d.getTime();
}

function observation(
	overview: CompanyOverview,
	projectId: string | null,
	at: number,
	reason: Check["reason"],
	note?: string,
): Check {
	const project = projectId
		? overview.projects.find((p) => p.id === projectId)
		: null;
	const { running, waiting, unread } = overview.stats;
	const focused = overview.attention.filter(
		(s) => !projectId || s.projectId === projectId,
	);
	const waitingIds = focused
		.filter((s) => s.status === "waiting")
		.map((s) => s.sessionId);
	const quietIds = focused
		.filter((s) => s.status === "running" && at - s.updatedAt >= 3600000)
		.map((s) => s.sessionId);
	for (const p of overview.projects) {
		if (
			p.leadSessionId &&
			p.leadStatus === "waiting" &&
			(!projectId || p.id === projectId)
		)
			waitingIds.push(p.leadSessionId);
	}
	return {
		at,
		reason,
		missing: !!projectId && !project,
		waitingIds: waitingIds.slice(0, 20),
		quietIds: quietIds.slice(0, 20),
		running: projectId ? (project?.runningCount ?? 0) : running,
		waiting: projectId ? (project?.waitingCount ?? 0) : waiting,
		unread: projectId ? (project?.unreadCount ?? 0) : unread,
		...(note ? { note } : {}),
	};
}

function saveCheck(
	ctx: HostServiceContext,
	goal: Goal,
	overview: CompanyOverview,
	at: number,
	reason: Check["reason"],
	note?: string,
) {
	const chat = requireChatRuntime(ctx);
	const sample = observation(overview, goal.projectId, at, reason, note);
	const previous = goal.history
		.slice()
		.reverse()
		.find(
			(x) =>
				x.reason === "scheduled" ||
				x.reason === "review" ||
				x.reason === "created",
		);
	sample.repeatedIds =
		sample.waitingIds?.filter((id) => previous?.waitingIds?.includes(id)) ?? [];
	const nextCheckAt =
		goal.status === "active"
			? reason === "review" && goal.nextCheckAt && goal.nextCheckAt > at
				? goal.nextCheckAt
				: nextReview(at, goal.cadence, goal.dueAt, goal.createdAt)
			: null;
	// Keep a year of daily samples and a separate budget for explicit decisions.
	const all = [...goal.history, sample];
	const history = all
		.filter((x) => x.reason !== "scheduled")
		.slice(-100)
		.concat(all.filter((x) => x.reason === "scheduled").slice(-366))
		.sort((a, b) => a.at - b.at);
	return chat.db
		.update(companyGoals)
		.set({ ...goal, history, nextCheckAt, updatedAt: at })
		.where(
			and(
				eq(companyGoals.id, goal.id),
				eq(companyGoals.organizationId, ctx.organizationId),
			),
		)
		.returning()
		.get();
}

export function checkDueGoals(ctx: HostServiceContext, now = Date.now()) {
	const chat = requireChatRuntime(ctx);
	const due = chat.db
		.select()
		.from(companyGoals)
		.where(
			and(
				eq(companyGoals.organizationId, ctx.organizationId),
				eq(companyGoals.status, "active"),
				lte(companyGoals.nextCheckAt, now),
			),
		)
		.all();
	if (!due.length) return 0;
	const overview = getCompanyOverview(ctx, { allAttention: true });
	// One observation on wake. Never fabricate snapshots of missed days.
	chat.db.transaction(() => {
		for (const goal of due) saveCheck(ctx, goal, overview, now, "scheduled");
	});
	return due.length;
}

export function startGoalWatch(ctx: HostServiceContext) {
	let stopped = false;
	const tick = () => {
		void wakeIfDue(ctx, Date.now(), () => stopped).catch((error) =>
			console.warn("[coordinator] wake failed", error),
		);
		try {
			checkDueGoals(ctx);
		} catch (error) {
			console.warn("[coordinator] goal check failed", error);
		}
	};
	const first = setTimeout(tick, 1000);
	const timer = setInterval(tick, 60000);
	first.unref?.();
	timer.unref?.();
	return () => {
		stopped = true;
		clearTimeout(first);
		clearInterval(timer);
	};
}

export function submitRequest(
	ctx: HostServiceContext,
	sessionId: string,
	raw: unknown,
) {
	const { title, outcome } = requestInput.parse(raw);
	const chat = requireChatRuntime(ctx);
	const session = chat.sessions.get(sessionId);
	if (
		!session ||
		session.closedByUser ||
		session.relationType === "archive" ||
		session.sessionKind === "company_lead"
	)
		throw new Error("An active requesting session is required");
	const organizationId = ctx.organizationId;
	const source = and(
		eq(coordinatorRequests.organizationId, organizationId),
		eq(coordinatorRequests.sourceSessionId, sessionId),
	);
	return chat.db.transaction(() => {
		const outstanding = chat.db
			.select()
			.from(coordinatorRequests)
			.where(
				and(
					source,
					inArray(coordinatorRequests.status, ["pending", "accepted"]),
				),
			)
			.all();
		const existing = outstanding.find(
			(r) => r.title === title && r.outcome === outcome,
		);
		if (existing) return { id: existing.id, status: existing.status };
		if (outstanding.length >= 20)
			throw new Error("Resolve existing requests before sending more");
		const now = Date.now();
		const id = randomUUID();
		chat.db
			.insert(coordinatorRequests)
			.values({
				id,
				organizationId,
				sourceSessionId: sessionId,
				title,
				outcome,
				status: "pending",
				createdAt: now,
				updatedAt: now,
			})
			.run();
		return { id, status: "pending" };
	});
}

export function myRequests(
	ctx: HostServiceContext,
	sessionId: string,
	raw: unknown,
) {
	const { id } = z
		.object({ id: z.string().min(1).optional() })
		.strict()
		.parse(raw ?? {});
	const r = coordinatorRequests;
	const requests = requireChatRuntime(ctx)
		.db.select({
			id: r.id,
			title: r.title,
			status: r.status,
			reply: r.reply,
			updatedAt: r.updatedAt,
		})
		.from(r)
		.where(
			and(
				eq(r.organizationId, ctx.organizationId),
				eq(r.sourceSessionId, sessionId),
				id ? eq(r.id, id) : undefined,
			),
		)
		.orderBy(desc(r.updatedAt))
		.limit(30)
		.all();
	return { requests };
}

export function changeGoal(
	ctx: HostServiceContext,
	input: z.output<typeof goalInput>,
) {
	const db = requireChatRuntime(ctx).db;
	const now = Date.now();
	const organizationId = ctx.organizationId;
	const overview = getCompanyOverview(ctx, { allAttention: true });
	const r = coordinatorRequests;
	return db.transaction(() => {
		if (input.action === "accept" || input.action === "return") {
			const request = db
				.select()
				.from(r)
				.where(and(eq(r.id, input.id), eq(r.organizationId, organizationId)))
				.get();
			if (!request) throw new Error("Request not found");
			if (request.status !== "pending")
				return { id: request.goalId ?? request.id, status: request.status };
			const goalId = input.action === "accept" ? randomUUID() : null;
			if (goalId && input.action === "accept") {
				db.insert(companyGoals)
					.values({
						id: goalId,
						title: request.title,
						organizationId,
						projectId: null,
						cadence: input.cadence,
						dueAt: null,
						status: "active",
						createdAt: now,
						updatedAt: now,
						nextCheckAt: nextReview(now, input.cadence, null),
						history: [
							observation(overview, null, now, "created", request.outcome),
						],
					})
					.run();
			}
			const status = goalId ? "accepted" : "returned";
			db.update(r)
				.set({ status, goalId, reply: input.reply ?? null, updatedAt: now })
				.where(and(eq(r.id, input.id), eq(r.organizationId, organizationId)))
				.run();
			return { id: goalId ?? request.id, status };
		}
		if (
			(input.action === "create" || input.action === "edit") &&
			input.projectId &&
			!overview.projects.some((p) => p.id === input.projectId)
		)
			throw new Error("Unknown project");
		if (input.action === "create") {
			const { title, projectId, cadence, dueAt } = input;
			const id = randomUUID();
			db.insert(companyGoals)
				.values({
					id,
					title,
					organizationId,
					projectId,
					cadence,
					dueAt,
					createdAt: now,
					updatedAt: now,
					status: "active",
					nextCheckAt: nextReview(now, cadence, dueAt),
					history: [observation(overview, projectId, now, "created")],
				})
				.run();
			return { id, status: "active" };
		}
		const goal = db
			.select()
			.from(companyGoals)
			.where(
				and(
					eq(companyGoals.id, input.id),
					eq(companyGoals.organizationId, organizationId),
				),
			)
			.get();
		if (!goal) throw new Error("Goal not found");
		if (input.action === "edit") {
			goal.title = input.title;
			goal.cadence = input.cadence;
			goal.projectId = input.projectId;
			goal.dueAt = input.dueAt;
		} else {
			if (
				(input.action === "pause" && goal.status !== "active") ||
				(input.action === "resume" && goal.status === "active") ||
				(input.action === "complete" && goal.status === "done")
			)
				throw new Error("Goal status changed");
			if (input.action === "pause") goal.status = "paused";
			if (input.action === "resume") goal.status = "active";
			if (input.action === "complete") goal.status = "done";
			if (
				input.action === "complete" ||
				input.action === "resume" ||
				input.reply
			) {
				db.update(r)
					.set({
						status: goal.status === "done" ? "completed" : "accepted",
						updatedAt: now,
						...(input.reply ? { reply: input.reply } : {}),
					})
					.where(
						and(eq(r.organizationId, organizationId), eq(r.goalId, goal.id)),
					)
					.run();
			}
		}
		saveCheck(
			ctx,
			goal,
			overview,
			now,
			input.action,
			input.action === "edit" ? undefined : input.note,
		);
		return { id: goal.id, status: goal.status };
	});
}

export function watchBoard(ctx: HostServiceContext) {
	const db = requireChatRuntime(ctx).db;
	const organizationId = ctx.organizationId;
	const r = coordinatorRequests;
	const requests = db
		.select({
			id: r.id,
			title: r.title,
			outcome: r.outcome,
			createdAt: r.createdAt,
			sourceSessionId: r.sourceSessionId,
			sourceTitle: chatSessionsLocal.title,
			workspaceId: chatSessionsLocal.scopeId,
		})
		.from(r)
		.leftJoin(
			chatSessionsLocal,
			eq(chatSessionsLocal.sessionId, r.sourceSessionId),
		)
		.where(and(eq(r.organizationId, organizationId), eq(r.status, "pending")))
		.orderBy(asc(r.createdAt))
		.all();
	const sources = new Map(
		db
			.select({
				goalId: r.goalId,
				sourceSessionId: r.sourceSessionId,
				workspaceId: chatSessionsLocal.scopeId,
				title: chatSessionsLocal.title,
				outcome: r.outcome,
				reply: r.reply,
			})
			.from(r)
			.leftJoin(
				chatSessionsLocal,
				eq(r.sourceSessionId, chatSessionsLocal.sessionId),
			)
			.where(
				and(
					eq(r.organizationId, organizationId),
					inArray(r.status, ["accepted", "completed"]),
				),
			)
			.all()
			.map((r) => [r.goalId, r]),
	);
	const goals = db
		.select()
		.from(companyGoals)
		.where(eq(companyGoals.organizationId, organizationId))
		.orderBy(desc(companyGoals.updatedAt))
		.all()
		.map(({ history, organizationId: _, ...goal }) => ({
			...goal,
			source: sources.get(goal.id) ?? null,
			latest: history.at(-1) ?? null,
			note:
				history
					.slice()
					.reverse()
					.find((x) => x.note)?.note ?? null,
			checks: history.length,
		}));
	return { requests, goals };
}

export function goalHistory(ctx: HostServiceContext, id: string) {
	const goal = requireChatRuntime(ctx)
		.db.select()
		.from(companyGoals)
		.where(
			and(
				eq(companyGoals.id, id),
				eq(companyGoals.organizationId, ctx.organizationId),
			),
		)
		.get();
	if (!goal) throw new Error("Goal not found");
	return { history: goal.history.slice().reverse() };
}
