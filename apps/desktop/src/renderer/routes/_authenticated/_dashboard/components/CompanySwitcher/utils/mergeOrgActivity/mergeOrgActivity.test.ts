import { describe, expect, test } from "bun:test";
import { mergeOrgActivity } from "./mergeOrgActivity";

describe("mergeOrgActivity", () => {
	test("combines cloud summary with live permission prompts for the active org", () => {
		const badge = mergeOrgActivity(
			{
				running: 1,
				needsInput: 0,
				attention: false,
				firstAttentionSessionId: null,
			},
			[
				{ id: "w1", agentStatus: "working" },
				{ id: "w2", agentStatus: "permission" },
			],
		);
		expect(badge.running).toBe(1);
		expect(badge.needsInput).toBe(1);
		expect(badge.attention).toBe(true);
		expect(badge.firstAttentionSessionId).toBe("w2");
	});

	test("keeps the cloud attention target when no live prompt exists", () => {
		const badge = mergeOrgActivity(
			{
				running: 0,
				needsInput: 1,
				attention: true,
				firstAttentionSessionId: "cloud-1",
			},
			[],
		);
		expect(badge).toEqual({
			running: 0,
			needsInput: 1,
			attention: true,
			firstAttentionSessionId: "cloud-1",
			completed: 0,
			firstCompletedSessionId: null,
		});
	});

	test("takes the max completed count across local and cloud and skips the open chat", () => {
		const badge = mergeOrgActivity(
			{
				running: 0,
				needsInput: 0,
				attention: false,
				firstAttentionSessionId: null,
				completed: 1,
				firstCompletedSessionId: "open-chat",
			},
			[],
			{
				running: 0,
				needsInput: 0,
				attention: false,
				firstAttentionSessionId: null,
				completed: 2,
				firstCompletedSessionId: "local-done",
			},
			{ excludeSessionId: "open-chat" },
		);
		expect(badge.completed).toBe(1);
		expect(badge.firstCompletedSessionId).toBe("local-done");
	});
});
