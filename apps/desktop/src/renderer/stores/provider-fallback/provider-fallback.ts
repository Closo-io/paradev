import { create } from "zustand";
import { persist } from "zustand/middleware";

export const PROVIDER_FALLBACK_STORAGE_KEY = "provider-fallback-v1";

export type ProviderFallback = {
	presetId: string;
	modelId: string | null;
};

interface ProviderFallbackState {
	fallback: ProviderFallback | null;
	setFallback: (fallback: ProviderFallback) => void;
	clearFallback: () => void;
}

export function sanitizeProviderFallback(
	value: unknown,
): ProviderFallback | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const raw =
		"fallback" in value ? (value as { fallback?: unknown }).fallback : value;
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const { presetId, modelId } = raw as {
		presetId?: unknown;
		modelId?: unknown;
	};
	if (typeof presetId !== "string" || presetId.length === 0) return null;
	return {
		presetId,
		modelId: typeof modelId === "string" && modelId.length > 0 ? modelId : null,
	};
}

export const useProviderFallbackStore = create<ProviderFallbackState>()(
	persist(
		(set) => ({
			fallback: null,
			setFallback: (fallback) => set({ fallback }),
			clearFallback: () => set({ fallback: null }),
		}),
		{
			name: PROVIDER_FALLBACK_STORAGE_KEY,
			version: 0,
			partialize: (state) => ({ fallback: state.fallback }),
			merge: (persisted, current) => ({
				...current,
				fallback: sanitizeProviderFallback(persisted),
			}),
		},
	),
);
