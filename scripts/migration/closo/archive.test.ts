import { describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { durableEventSchema } from "../../../packages/chat/src/protocol";
import { archiveSessionId, transcriptToArchiveEvents } from "./archive";
import type { MigrationSessionNode } from "./types";

describe("archive transcript conversion", () => {
	test("keeps user and assistant text as valid durable events", async () => {
		const dir = await mkdtemp(join(tmpdir(), "closo-archive-"));
		const sourcePath = join(dir, "agent.jsonl");
		await writeFile(
			sourcePath,
			`${JSON.stringify({ type: "user", uuid: "u1", sessionId: "root", agentId: "agent", timestamp: "2026-01-01T00:00:00Z", message: { content: "Question" } })}\n${JSON.stringify({ type: "assistant", uuid: "a1", sessionId: "root", agentId: "agent", timestamp: "2026-01-01T00:00:01Z", message: { content: [{ type: "text", text: "Answer" }] } })}\n`,
		);
		const node: MigrationSessionNode = {
			id: "claude-code:root:agent",
			source: "claude-code",
			sourceSessionId: "root",
			sourceAgentId: "agent",
			nativeSessionId: null,
			parentId: "claude-code:root",
			relationType: "subagent",
			sourcePath,
			contentHash: "hash",
			workdir: "/repo",
			title: "Subagent",
			createdAt: null,
			updatedAt: null,
		};
		const events = await transcriptToArchiveEvents(node);
		expect(events).toHaveLength(2);
		expect(events.map((entry) => entry.event.item.kind)).toEqual([
			"user_message",
			"agent_message",
		]);
		for (const entry of events) durableEventSchema.parse(entry.event);
		expect(archiveSessionId(node.id)).toBe(archiveSessionId(node.id));
	});
});
