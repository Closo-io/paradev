import { describe, expect, test } from "bun:test";
import { isPostHogDisabled, posthog } from "./analytics";

describe("analytics", () => {
	test("treats missing, self-hosted sentinel and DNT as disabled", () => {
		expect(isPostHogDisabled(undefined, {})).toBe(true);
		expect(isPostHogDisabled("", {})).toBe(true);
		expect(isPostHogDisabled("phc_selfhosted_disabled", {})).toBe(true);
		expect(isPostHogDisabled("phc_live_123", { DO_NOT_TRACK: "1" })).toBe(true);
		expect(isPostHogDisabled("phc_live_123", {})).toBe(false);
	});

	test("exposes safe no-op methods when disabled", async () => {
		expect(await posthog.isFeatureEnabled("flag", "user-1")).toBe(false);
		expect(await posthog.getAllFlags("user-1")).toEqual({});
		expect(
			await posthog.getFeatureFlagPayload("flag", "user-1"),
		).toBeUndefined();
		expect(
			posthog.capture({ distinctId: "user-1", event: "test" }),
		).toBeUndefined();
		await posthog.flush();
	});
});
