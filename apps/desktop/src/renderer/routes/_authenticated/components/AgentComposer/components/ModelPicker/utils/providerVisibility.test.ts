import { describe, expect, test } from "bun:test";
import { filterVisibleAgents, isKimiProvider } from "./providerVisibility";

const agents = [
	{ presetId: "claude" },
	{ presetId: "codex" },
	{ presetId: "kimi" },
	{ presetId: "gemini" },
];

describe("filterVisibleAgents", () => {
	test("defaults to Kimi only when no setting is stored", () => {
		expect(filterVisibleAgents(agents, null).map((a) => a.presetId)).toEqual([
			"kimi",
		]);
		expect(isKimiProvider("kimi-acp")).toBe(true);
		expect(isKimiProvider("kimi-code")).toBe(true);
	});

	test("lets the user re-enable another provider", () => {
		expect(
			filterVisibleAgents(agents, ["kimi", "codex"]).map((a) => a.presetId),
		).toEqual(["codex", "kimi"]);
	});

	test("keeps an open session's hidden provider visible as the current tab", () => {
		const shown = filterVisibleAgents(agents, null, "claude");
		expect(shown.map((a) => a.presetId)).toEqual(["claude", "kimi"]);
	});
});
