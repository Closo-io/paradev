import { describe, expect, test } from "bun:test";
import { isChatCapableAgent, pickDefaultAgent } from "./agentSelection";

const claude = {
	id: "uuid-claude",
	label: "Claude Code",
	presetId: "claude",
	iconId: "claude",
};
const kimi = {
	id: "uuid-kimi",
	label: "Kimi Code",
	presetId: "kimi",
	iconId: "kimi",
};
const codex = {
	id: "uuid-codex",
	label: "Codex",
	presetId: "codex",
	iconId: "codex",
};
const custom = { id: "uuid-custom", label: "Custom CLI", presetId: "custom" };

describe("pickDefaultAgent", () => {
	test("prefers a non-Claude chat-capable agent when stored choice is empty or stale", () => {
		expect(pickDefaultAgent([claude, kimi, codex], null)?.id).toBe("uuid-kimi");
		expect(pickDefaultAgent([claude, codex], "missing-uuid")?.id).toBe(
			"uuid-codex",
		);
	});

	test("respects an explicit stored agent even when it is Claude", () => {
		expect(pickDefaultAgent([claude, kimi], "uuid-claude")?.id).toBe(
			"uuid-claude",
		);
	});

	test("ignores the built-in superset pseudo-agent and falls back cleanly", () => {
		expect(
			pickDefaultAgent([{ id: "superset", label: "Superset" }, custom], null)
				?.id,
		).toBe("uuid-custom");
		expect(pickDefaultAgent([claude, custom], null)?.id).toBe("uuid-custom");
		expect(
			pickDefaultAgent([{ id: "superset", label: "Superset" }], null),
		).toBe(undefined);
	});

	test("detects chat capability through launchPresetId as well as presetId", () => {
		expect(
			isChatCapableAgent({
				...kimi,
				presetId: "custom",
				launchPresetId: "kimi",
			}),
		).toBe(true);
		expect(isChatCapableAgent(custom)).toBe(false);
	});
});
