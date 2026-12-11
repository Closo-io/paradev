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
		});
	});
});
