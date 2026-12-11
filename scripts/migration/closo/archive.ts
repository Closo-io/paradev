import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import type { DurableEvent } from "../../../packages/chat/src/protocol";
import { textFromContent } from "./transcript";
import type { MigrationSessionNode } from "./types";

export function archiveSessionId(nodeId: string): string {
	return `archive-${createHash("sha256").update(nodeId).digest("hex").slice(0, 32)}`;
}

function itemId(
	node: MigrationSessionNode,
	record: Record<string, unknown>,
	index: number,
): string {
	return typeof record.uuid === "string"
		? record.uuid
		: createHash("sha256")
				.update(`${node.id}:${index}`)
				.digest("hex")
				.slice(0, 32);
}

export async function transcriptToArchiveEvents(
	node: MigrationSessionNode,
): Promise<{ seq: number; event: DurableEvent }[]> {
	const events: { seq: number; event: DurableEvent }[] = [];
	const input = createReadStream(node.sourcePath, { encoding: "utf8" });
	const lines = createInterface({ input, crlfDelay: Infinity });
	let index = 0;
	for await (const line of lines) {
		if (!line.trim()) continue;
		index++;
		let record: Record<string, unknown>;
		try {
			record = JSON.parse(line) as Record<string, unknown>;
		} catch {
			continue;
		}
		if (record.type !== "user" && record.type !== "assistant") continue;
		const message = record.message as { content?: unknown } | undefined;
		const text = textFromContent(message?.content)?.trim();
		if (!text) continue;
		const startedAtMs =
			Date.parse(
				typeof record.timestamp === "string" ? record.timestamp : "",
			) || index;
		const id = itemId(node, record, index);
		const event: DurableEvent = {
			type: "item",
			turnId: "archive",
			item:
				record.type === "user"
					? {
							id,
							kind: "user_message",
							startedAtMs,
							content: [{ type: "text", text }],
						}
					: {
							id,
							kind: "agent_message",
							startedAtMs,
							text,
						},
		};
		events.push({ seq: events.length + 1, event });
	}
	return events;
}
