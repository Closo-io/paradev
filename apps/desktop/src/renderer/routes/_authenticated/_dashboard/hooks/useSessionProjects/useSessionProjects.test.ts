import { describe, expect, test } from "bun:test";
import {
	buildChatSessionOpenSearch,
	SessionOpenError,
	startChatSessionOpen,
} from "./useSessionProjects";

describe("buildChatSessionOpenSearch", () => {
	test("carries the sessionId and a fresh focusRequestId per open request", () => {
		const first = buildChatSessionOpenSearch("sess-1");
		const second = buildChatSessionOpenSearch("sess-1");
		expect(first.sessionId).toBe("sess-1");
		expect(first.focusRequestId).toBeTruthy();
		expect(second.focusRequestId).not.toBe(first.focusRequestId);
	});
});

describe("startChatSessionOpen", () => {
	test("navigates before opening the tab when openTab succeeds immediately", async () => {
		const calls: string[] = [];
		const result = await startChatSessionOpen({
			workspaceId: "ws-1",
			sessionId: "sess-1",
			navigate: async () => {
				calls.push("navigate");
			},
			openTab: async () => {
				calls.push("openTab");
			},
		});
		expect(calls).toEqual(["navigate", "openTab"]);
		expect(result).toEqual({ retried: false });
	});

	test("retries once after navigation settles when the layout row is not ready", async () => {
		const calls: string[] = [];
		let attempts = 0;
		const result = await startChatSessionOpen({
			workspaceId: "ws-1",
			sessionId: "sess-1",
			navigate: async () => {
				calls.push("navigate");
			},
			openTab: async () => {
				attempts += 1;
				calls.push(`openTab:${attempts}`);
				if (attempts === 1) {
					throw Object.assign(new Error("no pane layout row yet"), {
						data: { code: "PRECONDITION_FAILED" },
					});
				}
			},
			waitBeforeRetry: async () => {
				calls.push("wait");
			},
		});
		expect(calls).toEqual(["navigate", "openTab:1", "wait", "openTab:2"]);
		expect(result).toEqual({ retried: true });
	});

	test("surfaces a structured SessionOpenError for non-retryable and repeated failures", async () => {
		let calls = 0;
		const missing = startChatSessionOpen({
			workspaceId: "ws-1",
			sessionId: "sess-missing",
			navigate: async () => {},
			openTab: async () => {
				calls += 1;
				throw Object.assign(new Error("Chat session not found"), {
					data: { code: "NOT_FOUND" },
				});
			},
		});
		await expect(missing).rejects.toMatchObject({
			name: "SessionOpenError",
			code: "NOT_FOUND",
			sessionId: "sess-missing",
			workspaceId: "ws-1",
		});
		expect(calls).toBe(1);

		const stuck = startChatSessionOpen({
			workspaceId: "ws-2",
			sessionId: "sess-stuck",
			navigate: async () => {},
			openTab: async () => {
				throw Object.assign(new Error("layout row missing"), {
					data: { code: "PRECONDITION_FAILED" },
				});
			},
			waitBeforeRetry: async () => {},
		});
		await expect(stuck).rejects.toBeInstanceOf(SessionOpenError);
		await expect(stuck).rejects.toMatchObject({
			code: "PRECONDITION_FAILED",
			sessionId: "sess-stuck",
			workspaceId: "ws-2",
		});
	});
});
