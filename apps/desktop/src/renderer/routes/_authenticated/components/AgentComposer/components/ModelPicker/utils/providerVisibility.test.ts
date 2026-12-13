import { describe, expect, test } from "bun:test";
import {
	filterVisibleAgents,
	isCodexProvider,
	isDefaultVisibleProvider,
	isKimiProvider,
} from "./providerVisibility";

const agents = [
	{ presetId: "claude" },
	{ presetId: "codex" },
	{ presetId: "kimi" },
	{ presetId: "gemini" },
];

describe("filterVisibleAgents", () => {
	test("defaults to Kimi and Codex when no setting is stored", () => {
		expect(filterVisibleAgents(agents, null).map((a) => a.presetId)).toEqual([
			"codex",
			"kimi",
		]);
		expect(isKimiProvider("kimi-acp")).toBe(true);
		expect(isKimiProvider("kimi-code")).toBe(true);
		expect(isCodexProvider("codex-acp")).toBe(true);
		expect(isDefaultVisibleProvider("chatgpt")).toBe(true);
		expect(isDefaultVisibleProvider("claude")).toBe(false);
	});

	test("lets the user hide a default provider and re-enable another", () => {
		expect(
			filterVisibleAgents(agents, ["kimi"]).map((a) => a.presetId),
		).toEqual(["kimi"]);
		expect(
			filterVisibleAgents(agents, ["kimi", "claude"]).map((a) => a.presetId),
		).toEqual(["claude", "kimi"]);
	});

	test("keeps an open session's hidden provider visible as the current tab", () => {
		const shown = filterVisibleAgents(agents, null, "claude");
		expect(shown.map((a) => a.presetId)).toEqual(["claude", "codex", "kimi"]);
	});
});
