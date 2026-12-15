import {
	auditSessionStructure,
	type ChatSessionRow,
	chatJournal,
	chatSessionsLocal,
	type SessionChangeActor,
	sessionChangeItems,
	sessionChangeSets,
	sessionHasUserMessages,
} from "@superset/chat-runtime";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, like } from "drizzle-orm";
import { z } from "zod";
import type { HostServiceContext } from "../../../types";
import { requireChatRuntime } from "../sessions/session-service";
import { resolveSessionTitle } from "../sessions/session-title";
import { getSessionRules, requireSessionProject } from "./rules-service";

export type SessionStateSnapshot = {
	title: string | null;
	customTitle: string | null;
	parentSessionId: string | null;
	relationType: ChatSessionRow["relationType"];
};

export const SESSION_FIX_LIMIT = 50;

const proposalSchema = z.object({
	sessionId: z.string().min(1),
	action: z.enum(["rename", "reparent", "archive"]),
	currentTitle: z.string().nullable(),
	suggestedTitle: z.string().trim().min(1).max(120).optional(),
	currentParentId: z.string().min(1).nullable().optional(),
	suggestedParentId: z.string().min(1).nullable().optional(),
	reason: z.string().min(1),
	reasonCode: z
		.enum([
			"archive_empty_stub",
			"reparent_orphan",
			"lift_depth",
			"reparent_map_repo",
			"reparent_map_keyword",
			"rename_placeholder",
			"rename_untitled",
			"shorten_title",
		])
		.optional(),
	reasonParams: z
		.object({
			targetTitle: z.string().optional(),
			maxTitleLength: z.number().int().optional(),
			maxDepth: z.number().int().optional(),
			mapLabel: z.string().optional(),
		})
		.optional(),
	confidence: z.number().min(0).max(1),
	risk: z.enum(["safe", "needs_approval"]),
});

function snapshotOf(row: ChatSessionRow): SessionStateSnapshot {
	return {
		title: row.title,
		customTitle: row.customTitle,
		parentSessionId: row.parentSessionId,
		relationType: row.relationType,
	};
}

function firstUserMessagesBySession(
	ctx: HostServiceContext,
	sessionIds: readonly string[],
): Map<string, string> {
	if (sessionIds.length === 0) return new Map();
	const chat = requireChatRuntime(ctx);
	const rows = chat.db
		.select({
			sessionId: chatJournal.sessionId,
			seq: chatJournal.seq,
			eventJson: chatJournal.eventJson,
		})
		.from(chatJournal)
		.where(
			and(
				inArray(chatJournal.sessionId, [...sessionIds]),
				like(chatJournal.eventJson, '%"user_message"%'),
			),
		)
		.orderBy(chatJournal.seq)
		.all();
	const result = new Map<string, string>();
	for (const row of rows) {
		if (result.has(row.sessionId)) continue;
		try {
			const event = JSON.parse(row.eventJson) as {
				item?: {
					kind?: string;
					content?: Array<{ type?: string; text?: string }>;
				};
			};
			if (event.item?.kind !== "user_message") continue;
			const text = (event.item.content ?? [])
				.flatMap((part) =>
					part.type === "text" && part.text ? [part.text] : [],
				)
				.join(" ")
				.trim();
			if (text) result.set(row.sessionId, text);
		} catch {}
	}
	return result;
}

export function runSessionAudit(ctx: HostServiceContext, projectId: string) {
	const project = requireSessionProject(ctx, projectId);
	const chat = requireChatRuntime(ctx);
	const rules = getSessionRules(ctx, projectId);
	const rows = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.projectId, projectId))
		.all();
	const messages = firstUserMessagesBySession(
		ctx,
		rows.map((row) => row.sessionId),
	);
	return auditSessionStructure({
		projectId,
		repositoryPaths: project.repositoryPaths,
		sessions: rows,
		rules: {
			businessPrefix: rules.businessPrefix,
			mapMarkdown: rules.mapMarkdown,
			customInstructions: rules.customInstructions,
		},
		leadSessionId: project.leadSessionId,
		firstMessageOf: (row) => messages.get(row.sessionId) ?? null,
		hasUserMessages: (row) =>
			Boolean(row.title?.trim() && row.customTitle?.trim()) ||
			sessionHasUserMessages(chat.db, row.sessionId),
	});
}

function wouldCreateCycle(
	byId: ReadonlyMap<string, ChatSessionRow>,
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

export async function applySessionFixes(
	ctx: HostServiceContext,
	input: {
		projectId: string;
		proposals: readonly z.infer<typeof proposalSchema>[];
		actor: SessionChangeActor;
		summary?: string;
	},
) {
	const project = requireSessionProject(ctx, input.projectId);
	const chat = requireChatRuntime(ctx);
	if (input.proposals.length === 0) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "No changes to apply",
		});
	}
	const proposals = z
		.array(proposalSchema)
		.max(SESSION_FIX_LIMIT)
		.parse(input.proposals);
	const allRows = chat.db.select().from(chatSessionsLocal).all();
	const byId = new Map(allRows.map((row) => [row.sessionId, row]));
	for (const proposal of proposals) {
		const target = byId.get(proposal.sessionId);
		if (!target || target.projectId !== input.projectId) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: `Session ${proposal.sessionId} does not belong to this project`,
			});
		}
		if (target.sessionKind === "project_lead" && proposal.action !== "rename") {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message:
					"A project lead cannot be moved or archived by session hygiene",
			});
		}
		if (proposal.action === "reparent" && proposal.suggestedParentId) {
			const parent = byId.get(proposal.suggestedParentId);
			if (!parent || parent.projectId !== input.projectId) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Parent ${proposal.suggestedParentId} is outside this project`,
				});
			}
			if (
				parent.sessionKind === "project_lead" &&
				target.sessionKind === "project_lead"
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "A project lead cannot be nested",
				});
			}
			if (
				wouldCreateCycle(byId, proposal.sessionId, proposal.suggestedParentId)
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Moving ${proposal.sessionId} would create a cycle`,
				});
			}
		}
	}

	for (const proposal of proposals) {
		if (
			proposal.action === "archive" &&
			chat.live.get(proposal.sessionId) !== null
		) {
			await chat.commands.closeSession({
				sessionId: proposal.sessionId,
				userClosed: true,
			});
		}
	}

	const changeSetId = crypto.randomUUID();
	const now = Date.now();
	const items: Array<{
		id: string;
		sessionId: string;
		action: "rename" | "reparent" | "archive" | "unarchive";
		reason: string;
		before: SessionStateSnapshot;
		after: SessionStateSnapshot;
	}> = [];

	chat.db.transaction((tx) => {
		tx.insert(sessionChangeSets)
			.values({
				id: changeSetId,
				projectId: input.projectId,
				actor: input.actor,
				summary:
					input.summary?.trim() ||
					`Applied ${proposals.length} session hygiene change${proposals.length === 1 ? "" : "s"}`,
				createdAt: now,
				undoneAt: null,
			})
			.run();
		for (const proposal of proposals) {
			const row = tx
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, proposal.sessionId))
				.get();
			if (!row) continue;
			const before = snapshotOf(row);
			const updates: Partial<typeof chatSessionsLocal.$inferInsert> = {
				updatedAt: now,
			};
			if (proposal.action === "rename" && proposal.suggestedTitle) {
				updates.title = proposal.suggestedTitle;
				updates.customTitle = proposal.suggestedTitle;
			} else if (proposal.action === "reparent") {
				updates.parentSessionId = proposal.suggestedParentId ?? null;
				if (row.relationType !== "archive") {
					updates.relationType = proposal.suggestedParentId
						? "subagent"
						: "root";
				}
			} else if (proposal.action === "archive") {
				updates.relationType = "archive";
				updates.parentSessionId = null;
			}
			tx.update(chatSessionsLocal)
				.set(updates)
				.where(eq(chatSessionsLocal.sessionId, proposal.sessionId))
				.run();
			const updated = tx
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, proposal.sessionId))
				.get();
			const after = updated ? snapshotOf(updated) : before;
			const item = {
				id: crypto.randomUUID(),
				sessionId: proposal.sessionId,
				action: proposal.action,
				reason: proposal.reason,
				reasonCode: proposal.reasonCode ?? null,
				reasonParamsJson: proposal.reasonParams
					? JSON.stringify(proposal.reasonParams)
					: null,
				before,
				after,
			};
			items.push(item);
			tx.insert(sessionChangeItems)
				.values({
					id: item.id,
					changeSetId,
					sessionId: item.sessionId,
					sessionTitleSnapshot:
						resolveSessionTitle(chat.db, row) ?? row.sessionId,
					action: item.action,
					reason: item.reason,
					reasonCode: item.reasonCode,
					reasonParamsJson: item.reasonParamsJson,
					beforeJson: JSON.stringify(before),
					afterJson: JSON.stringify(after),
					undoneAt: null,
				})
				.run();
		}
	});

	for (const item of items) {
		if (item.action === "rename" && item.after.title !== item.before.title) {
			const sourceRow = byId.get(item.sessionId);
			chat.journal.forget(item.sessionId);
			chat.journal.append(item.sessionId, {
				type: "session",
				session: {
					status: sourceRow?.status ?? "idle",
					harness: sourceRow?.harness ?? "",
					title: item.after.title ?? "",
					...(sourceRow?.harnessSessionId
						? { harnessSessionId: sourceRow.harnessSessionId }
						: {}),
				},
			});
		}
	}
	if (project.leadSessionId && items.length > 0) {
		const atMs = Date.now();
		chat.journal.append(project.leadSessionId, {
			type: "item",
			turnId: `hygiene-${changeSetId}`,
			item: {
				id: crypto.randomUUID(),
				kind: "notice",
				noticeKind: "info",
				startedAtMs: atMs,
				completedAtMs: atMs,
				changeSetId,
				text: `Session hygiene: ${items.length} change${items.length === 1 ? "" : "s"}`,
			},
		});
		chat.journal.announce(project.leadSessionId);
	}
	return { changeSetId, count: items.length, items };
}

export function listSessionChanges(
	ctx: HostServiceContext,
	projectId: string,
	limit = 10,
) {
	requireSessionProject(ctx, projectId);
	const chat = requireChatRuntime(ctx);
	const sets = chat.db
		.select()
		.from(sessionChangeSets)
		.where(eq(sessionChangeSets.projectId, projectId))
		.orderBy(desc(sessionChangeSets.createdAt))
		.limit(Math.min(Math.max(limit, 1), 50))
		.all();
	if (sets.length === 0) return [];
	const items = chat.db
		.select()
		.from(sessionChangeItems)
		.where(
			inArray(
				sessionChangeItems.changeSetId,
				sets.map((set) => set.id),
			),
		)
		.all();
	return sets.map((set) => ({
		...set,
		items: items.filter((item) => item.changeSetId === set.id),
	}));
}

export function getSessionChangeSet(
	ctx: HostServiceContext,
	changeSetId: string,
) {
	const chat = requireChatRuntime(ctx);
	const set = chat.db
		.select()
		.from(sessionChangeSets)
		.where(eq(sessionChangeSets.id, changeSetId))
		.get();
	if (!set)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Change set ${changeSetId} not found`,
		});
	const items = chat.db
		.select()
		.from(sessionChangeItems)
		.where(eq(sessionChangeItems.changeSetId, changeSetId))
		.all();
	return { ...set, items };
}

export function undoSessionChangeItem(
	ctx: HostServiceContext,
	changeItemId: string,
) {
	const chat = requireChatRuntime(ctx);
	const item = chat.db
		.select()
		.from(sessionChangeItems)
		.where(eq(sessionChangeItems.id, changeItemId))
		.get();
	if (!item)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Change item ${changeItemId} not found`,
		});
	if (item.undoneAt !== null) {
		return { itemId: item.id, undone: true, alreadyUndone: true };
	}
	const row = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, item.sessionId))
		.get();
	if (!row)
		throw new TRPCError({
			code: "CONFLICT",
			message: `Session ${item.sessionId} no longer exists; cannot undo`,
		});
	const after = JSON.parse(item.afterJson) as SessionStateSnapshot;
	const current = snapshotOf(row);
	if (
		current.title !== after.title ||
		current.customTitle !== after.customTitle ||
		current.parentSessionId !== after.parentSessionId ||
		current.relationType !== after.relationType
	) {
		throw new TRPCError({
			code: "CONFLICT",
			message:
				"Session was modified after this change; undo skipped to avoid overwriting newer edits",
		});
	}
	const before = JSON.parse(item.beforeJson) as SessionStateSnapshot;
	const now = Date.now();
	chat.db.transaction((tx) => {
		tx.update(chatSessionsLocal)
			.set({ ...before, updatedAt: now })
			.where(eq(chatSessionsLocal.sessionId, item.sessionId))
			.run();
		tx.update(sessionChangeItems)
			.set({ undoneAt: now })
			.where(eq(sessionChangeItems.id, item.id))
			.run();
		const remaining = tx
			.select({ id: sessionChangeItems.id })
			.from(sessionChangeItems)
			.where(
				and(
					eq(sessionChangeItems.changeSetId, item.changeSetId),
					isNull(sessionChangeItems.undoneAt),
				),
			)
			.all();
		if (remaining.length === 0) {
			tx.update(sessionChangeSets)
				.set({ undoneAt: now })
				.where(eq(sessionChangeSets.id, item.changeSetId))
				.run();
		}
	});
	if (before.title !== current.title) {
		chat.journal.forget(item.sessionId);
		chat.journal.append(item.sessionId, {
			type: "session",
			session: {
				status: row.status,
				harness: row.harness,
				title: before.title ?? "",
				...(row.harnessSessionId
					? { harnessSessionId: row.harnessSessionId }
					: {}),
			},
		});
	}
	return { itemId: item.id, undone: true, alreadyUndone: false };
}

export function undoSessionChangeSet(
	ctx: HostServiceContext,
	changeSetId: string,
) {
	const set = getSessionChangeSet(ctx, changeSetId);
	const undoneItemIds: string[] = [];
	const conflicts: Array<{ itemId: string; message: string }> = [];
	for (const item of [...set.items].reverse()) {
		if (item.undoneAt !== null) continue;
		try {
			undoSessionChangeItem(ctx, item.id);
			undoneItemIds.push(item.id);
		} catch (error) {
			conflicts.push({
				itemId: item.id,
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}
	return { changeSetId, undoneItemIds, conflicts };
}
