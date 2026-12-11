import {
	type ChatDb,
	type ChatSessionRow,
	chatJournal,
} from "@superset/chat-runtime";
import { and, asc, eq, like } from "drizzle-orm";

function firstUserMessageTitle(db: ChatDb, sessionId: string): string | null {
	const row = db
		.select({ eventJson: chatJournal.eventJson })
		.from(chatJournal)
		.where(
			and(
				eq(chatJournal.sessionId, sessionId),
				like(chatJournal.eventJson, '%"user_message"%'),
			),
		)
		.orderBy(asc(chatJournal.seq))
		.limit(1)
		.get();
	if (!row) return null;
	try {
		const event = JSON.parse(row.eventJson) as {
			item?: {
				kind?: string;
				content?: Array<{ type?: string; text?: string }>;
			};
		};
		if (event.item?.kind !== "user_message") return null;
		const text = (event.item.content ?? [])
			.flatMap((part) => (part.type === "text" && part.text ? [part.text] : []))
			.join(" ")
			.replace(/\s+/g, " ")
			.trim();
		if (!text) return null;
		return text.length > 120 ? `${text.slice(0, 117)}…` : text;
	} catch {
		return null;
	}
}

export function resolveSessionTitle(
	db: ChatDb,
	session: Pick<ChatSessionRow, "sessionId" | "title">,
): string | null {
	return session.title?.trim() || firstUserMessageTitle(db, session.sessionId);
}
