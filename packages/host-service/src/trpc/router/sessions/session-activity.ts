import type { ChatRuntime, ChatSessionRow } from "@superset/chat-runtime";
import { chatJournal, chatSessionsLocal } from "@superset/chat-runtime";
import { and, eq, exists, gt, isNull, like, ne, or } from "drizzle-orm";

// A persisted "running" row may survive the process that owned its turn.
// Never infer the start of a turn from updatedAt (it advances during streaming).
export function sessionActivity(
	chat: ChatRuntime,
	row: Pick<ChatSessionRow, "sessionId" | "status" | "closedByUser">,
) {
	const session = chat.live.get(row.sessionId);
	const turn = session?.turn;
	const stale =
		row.status === "running" ||
		row.status === "starting" ||
		row.status === "awaiting_input";
	const status = session?.state.status ?? (stale ? "idle" : row.status);
	return {
		live: !!session && status !== "dead",
		status,
		runningSince:
			!row.closedByUser && status === "running" && turn?.status === "running"
				? turn.startedAtMs
				: null,
	};
}

// Stop at the first reply in each candidate session instead of grouping the
// entire journal on every organization activity refresh.
export function unreadReplies(chat: ChatRuntime) {
	return new Set(
		chat.db
			.select({ sessionId: chatSessionsLocal.sessionId })
			.from(chatSessionsLocal)
			.where(
				and(
					ne(chatSessionsLocal.relationType, "archive"),
					eq(chatSessionsLocal.closedByUser, false),
					eq(chatSessionsLocal.status, "idle"),
					or(
						isNull(chatSessionsLocal.lastReadAt),
						gt(chatSessionsLocal.updatedAt, chatSessionsLocal.lastReadAt),
					),
					exists(
						chat.db
							.select({ sessionId: chatJournal.sessionId })
							.from(chatJournal)
							.where(
								and(
									eq(chatJournal.sessionId, chatSessionsLocal.sessionId),
									like(chatJournal.eventJson, '%"agent_message"%'),
								),
							),
					),
				),
			)
			.all()
			.map((row) => row.sessionId),
	);
}
