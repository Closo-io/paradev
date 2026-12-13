import type { SessionStatus } from "@superset/chat/protocol";
import { and, desc, eq, like } from "drizzle-orm";
import type { ChatDb, ChatSessionRow } from "../db";
import { chatJournal, chatSessionsLocal } from "../db";

export function sessionHasUserMessages(db: ChatDb, sessionId: string): boolean {
	return Boolean(
		db
			.select({ sessionId: chatJournal.sessionId })
			.from(chatJournal)
			.where(
				and(
					eq(chatJournal.sessionId, sessionId),
					like(chatJournal.eventJson, '%"user_message"%'),
				),
			)
			.limit(1)
			.get(),
	);
}

const STUB_TITLE_UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTechnicalStubCandidate(
	row: Pick<
		ChatSessionRow,
		"customTitle" | "sessionKind" | "parentSessionId" | "title"
	>,
): boolean {
	if (row.customTitle) return false;
	if (row.sessionKind != null && row.sessionKind !== "dialog") return false;
	if (row.parentSessionId != null) return false;
	const title = row.title?.trim();
	return !title || STUB_TITLE_UUID_PATTERN.test(title);
}

export function computeHasUserMessagesForStubCandidates<
	Row extends Pick<
		ChatSessionRow,
		"sessionId" | "customTitle" | "sessionKind" | "parentSessionId" | "title"
	>,
>(db: ChatDb, rows: readonly Row[]): (boolean | undefined)[] {
	return rows.map((row) =>
		isTechnicalStubCandidate(row)
			? sessionHasUserMessages(db, row.sessionId)
			: undefined,
	);
}

export type SessionRowInsert = typeof chatSessionsLocal.$inferInsert & {
	closedAt: number | null;
};

export type SessionProjection = {
	status: SessionStatus;
	title: string | null;
	harnessSessionId: string | null;
	queuedCount: number;
	updatedAt: number;
};

export function readSessionRow(
	db: ChatDb,
	sessionId: string,
): ChatSessionRow | null {
	return (
		db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.get() ?? null
	);
}

export function insertSessionRow(db: ChatDb, row: SessionRowInsert): void {
	db.insert(chatSessionsLocal).values(row).run();
}

export function setSessionEpoch(
	db: ChatDb,
	sessionId: string,
	epoch: string,
	updatedAt: number,
): void {
	db.update(chatSessionsLocal)
		.set({ epoch, updatedAt })
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export function resetSessionForEpoch(
	db: ChatDb,
	sessionId: string,
	epoch: string,
	status: SessionStatus,
	updatedAt: number,
	agentConfigId: string | null,
): void {
	const existing = db
		.select({
			title: chatSessionsLocal.title,
			customTitle: chatSessionsLocal.customTitle,
		})
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.get();
	db.update(chatSessionsLocal)
		.set({
			epoch,
			status,
			agentConfigId,
			title: existing?.customTitle ?? existing?.title ?? null,
			queuedCount: 0,
			updatedAt,
			closedAt: null,
			closedByUser: false,
		})
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export function setHarnessSessionId(
	db: ChatDb,
	sessionId: string,
	harnessSessionId: string | null,
): void {
	db.update(chatSessionsLocal)
		.set({ harnessSessionId })
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export function removeSessionRow(db: ChatDb, sessionId: string): void {
	db.delete(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export function markSessionClosed(
	db: ChatDb,
	sessionId: string,
	closedAt: number,
	byUser = false,
): void {
	db.update(chatSessionsLocal)
		.set({ closedAt, ...(byUser ? { closedByUser: true } : {}) })
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export function markSessionOpen(db: ChatDb, sessionId: string): void {
	db.update(chatSessionsLocal)
		.set({ closedAt: null, closedByUser: false })
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export function writeSessionProjection(
	db: ChatDb,
	sessionId: string,
	projection: SessionProjection,
): void {
	const customTitle = db
		.select({ customTitle: chatSessionsLocal.customTitle })
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.get()?.customTitle;
	db.update(chatSessionsLocal)
		.set({
			...projection,
			title: customTitle ?? projection.title,
		})
		.where(eq(chatSessionsLocal.sessionId, sessionId))
		.run();
}

export class ChatSessionStore {
	constructor(private readonly db: ChatDb) {}

	get(sessionId: string): ChatSessionRow | null {
		return readSessionRow(this.db, sessionId);
	}

	markClosed(
		sessionId: string,
		{ byUser = false, closedAt = Date.now() } = {},
	): void {
		markSessionClosed(this.db, sessionId, closedAt, byUser);
	}

	markOpen(sessionId: string): void {
		markSessionOpen(this.db, sessionId);
	}

	list(): ChatSessionRow[] {
		return this.db
			.select()
			.from(chatSessionsLocal)
			.orderBy(desc(chatSessionsLocal.updatedAt))
			.all();
	}

	/** The latest chat in a scope that ran this agent session. */
	findByHarnessSession(
		scopeId: string,
		harness: string,
		harnessSessionId: string,
	): ChatSessionRow | null {
		return (
			this.db
				.select()
				.from(chatSessionsLocal)
				.where(
					and(
						eq(chatSessionsLocal.scopeId, scopeId),
						eq(chatSessionsLocal.harness, harness),
						eq(chatSessionsLocal.harnessSessionId, harnessSessionId),
					),
				)
				.orderBy(desc(chatSessionsLocal.updatedAt))
				.get() ?? null
		);
	}

	listByScope(scopeId: string): ChatSessionRow[] {
		return this.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.scopeId, scopeId))
			.orderBy(desc(chatSessionsLocal.updatedAt))
			.all();
	}
}
