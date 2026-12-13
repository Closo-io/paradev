import { beforeEach, describe, expect, test } from "bun:test";
import {
	sanitizeProviderFallback,
	useProviderFallbackStore,
} from "./provider-fallback";

describe("providerFallback store", () => {
	beforeEach(() => {
		useProviderFallbackStore.getState().clearFallback();
	});

	test("stores and clears the fallback provider and model", () => {
		expect(useProviderFallbackStore.getState().fallback).toBeNull();
		useProviderFallbackStore
			.getState()
			.setFallback({ presetId: "kimi", modelId: "kimi-code" });
		expect(useProviderFallbackStore.getState().fallback).toEqual({
			presetId: "kimi",
			modelId: "kimi-code",
		});
		useProviderFallbackStore.getState().clearFallback();
		expect(useProviderFallbackStore.getState().fallback).toBeNull();
	});

	test("sanitizes persisted values and drops malformed entries", () => {
		expect(
			sanitizeProviderFallback({
				fallback: { presetId: "codex", modelId: "gpt-6.3-astra" },
			}),
		).toEqual({ presetId: "codex", modelId: "gpt-6.3-astra" });
		expect(sanitizeProviderFallback({ presetId: "kimi" })).toEqual({
			presetId: "kimi",
			modelId: null,
		});
		expect(sanitizeProviderFallback({ presetId: "" })).toBeNull();
		expect(sanitizeProviderFallback(null)).toBeNull();
	});
});
