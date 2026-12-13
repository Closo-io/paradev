import { describe, expect, test } from "bun:test";
import { resolveProviderAvailability } from "./providerAvailability";

describe("resolveProviderAvailability", () => {
	test("always allows Kimi", () => {
		expect(
			resolveProviderAvailability({
				presetId: "kimi",
				visiblePresetIds: ["codex"],
				onThisMachine: true,
			}),
		).toEqual({ unavailable: false, checking: false, reason: null });
	});

	test("flags a provider hidden in the model picker", () => {
		expect(
			resolveProviderAvailability({
				presetId: "codex",
				visiblePresetIds: ["kimi"],
				onThisMachine: true,
				localBinary: { installed: true, usable: true },
			}),
		).toEqual({ unavailable: true, checking: false, reason: "hidden" });
	});

	test("checks the local Codex binary before spawning it", () => {
		expect(
			resolveProviderAvailability({
				presetId: "codex",
				visiblePresetIds: null,
				onThisMachine: true,
			}).checking,
		).toBe(true);
		expect(
			resolveProviderAvailability({
				presetId: "codex",
				visiblePresetIds: null,
				onThisMachine: true,
				localBinary: { installed: false, usable: false },
			}),
		).toEqual({ unavailable: true, checking: false, reason: "missing" });
		expect(
			resolveProviderAvailability({
				presetId: "codex",
				visiblePresetIds: null,
				onThisMachine: true,
				localBinary: { installed: true, usable: false },
			}),
		).toEqual({ unavailable: true, checking: false, reason: "outdated" });
		expect(
			resolveProviderAvailability({
				presetId: "codex",
				visiblePresetIds: null,
				onThisMachine: true,
				localBinary: { installed: true, usable: true },
			}).unavailable,
		).toBe(false);
	});

	test("does not gate a remote host on the local binary", () => {
		expect(
			resolveProviderAvailability({
				presetId: "codex",
				visiblePresetIds: null,
				onThisMachine: false,
			}),
		).toEqual({ unavailable: false, checking: false, reason: null });
	});
});
