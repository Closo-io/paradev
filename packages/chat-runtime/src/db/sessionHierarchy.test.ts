import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import {
	createBunChatDb,
	createTestRuntime,
} from "../testing/testRuntime/testRuntime";
import { FAKE_HARNESS, fakeHarnessRegistry } from "../testing/testUtils";
import { chatSessionsLocal } from "./schema";

describe("chat session hierarchy", () => {
	test("persists parent, relation and import provenance", () => {
		const dataDir = mkdtempSync(join(tmpdir(), "chat-hierarchy-"));
		const db = createBunChatDb({ dataDir });

		db.insert(chatSessionsLocal)
			.values({
				sessionId: "chat-child",
				scopeId: "workspace-1",
				harness: "claude",
				epoch: "epoch-1",
				status: "idle",
				updatedAt: 1,
				closedAt: null,
				parentSessionId: "chat-root",
				relationType: "subagent",
				source: "claude-code",
				sourceSessionId: "native-root",
				sourceAgentId: "agent-1",
				importBatchId: "batch-1",
				sourcePath: "/tmp/agent-1.jsonl",
				contentHash: "sha256-1",
			})
			.run();

		const row = db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, "chat-child"))
			.get();

		expect(row).toMatchObject({
			parentSessionId: "chat-root",
			relationType: "subagent",
			source: "claude-code",
			sourceSessionId: "native-root",
			sourceAgentId: "agent-1",
			importBatchId: "batch-1",
			sourcePath: "/tmp/agent-1.jsonl",
			contentHash: "sha256-1",
		});
	});

	test("keeps existing sessions at the root", () => {
		const dataDir = mkdtempSync(join(tmpdir(), "chat-hierarchy-default-"));
		const db = createBunChatDb({ dataDir });

		db.insert(chatSessionsLocal)
			.values({
				sessionId: "chat-root",
				scopeId: "workspace-1",
				harness: "claude",
				epoch: "epoch-1",
				status: "idle",
				updatedAt: 1,
				closedAt: null,
			})
			.run();

		const row = db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, "chat-root"))
			.get();

		expect(row?.relationType).toBe("root");
		expect(row?.parentSessionId).toBeNull();
		expect(row?.source).toBe("paradev");
	});

	test("passes hierarchy through session creation", () => {
		const { harnesses } = fakeHarnessRegistry({ turns: [] });
		const runtime = createTestRuntime({ harnesses });
		const created = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: "workspace-1",
			cwd: "/tmp/workspace-1",
			harness: FAKE_HARNESS,
			hierarchy: {
				parentSessionId: "chat-root",
				relationType: "workflow",
				source: "claude-code",
				sourceSessionId: "native-root",
				sourceAgentId: "workflow-agent",
				importBatchId: "batch-1",
			},
		});

		const row = runtime.sessions.get(created.sessionId);
		expect(row).toMatchObject({
			parentSessionId: "chat-root",
			relationType: "workflow",
			source: "claude-code",
			sourceSessionId: "native-root",
			sourceAgentId: "workflow-agent",
			importBatchId: "batch-1",
		});
	});

	test("inherits project, title and kind when a chat resumes into a replacement", async () => {
		const { FakeHarness } = await import("../harness/fake");
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new FakeHarness({
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "native-lead" },
								},
							],
							turns: [[], []],
						}),
				],
			]),
		});
		const original = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: "workspace-1",
			cwd: "/tmp/workspace-1",
			harness: FAKE_HARNESS,
			projectId: "project-1",
			repositoryPaths: ["/repo"],
			sessionKind: "project_lead",
			title: "Project lead — Closo",
		});
		await new Promise((resolve) => setTimeout(resolve, 10));
		await runtime.commands.closeSession({ sessionId: original.sessionId });

		const resumed = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: "workspace-1",
			cwd: "/tmp/workspace-1",
			harness: FAKE_HARNESS,
			resume: {
				harnessSessionId: "native-lead",
				replacesSessionId: original.sessionId,
			},
		});

		expect(runtime.sessions.get(resumed.sessionId)).toMatchObject({
			projectId: "project-1",
			repositoryPaths: ["/repo"],
			sessionKind: "project_lead",
			title: "Project lead — Closo",
		});
		await runtime.dispose();
	});
});
