import {
	isCodexProvider,
	isKimiProvider,
} from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/utils/providerVisibility";

export type ProviderUnavailabilityReason = "hidden" | "missing" | "outdated";

export type ProviderAvailability = {
	unavailable: boolean;
	checking: boolean;
	reason: ProviderUnavailabilityReason | null;
};

export function resolveProviderAvailability(input: {
	presetId: string | undefined;
	iconId?: string | null;
	visiblePresetIds: readonly string[] | null;
	localBinary?: { installed: boolean; usable: boolean };
	onThisMachine: boolean;
}): ProviderAvailability {
	const { presetId, iconId, visiblePresetIds, localBinary, onThisMachine } =
		input;
	if (!presetId || isKimiProvider(presetId, iconId)) {
		return { unavailable: false, checking: false, reason: null };
	}
	if (
		visiblePresetIds !== null &&
		!visiblePresetIds.includes(presetId) &&
		!(iconId != null && visiblePresetIds.includes(iconId))
	) {
		return { unavailable: true, checking: false, reason: "hidden" };
	}
	if (isCodexProvider(presetId, iconId) && onThisMachine) {
		if (!localBinary) {
			return { unavailable: false, checking: true, reason: null };
		}
		if (!localBinary.usable) {
			return {
				unavailable: true,
				checking: false,
				reason: localBinary.installed ? "outdated" : "missing",
			};
		}
	}
	return { unavailable: false, checking: false, reason: null };
}
