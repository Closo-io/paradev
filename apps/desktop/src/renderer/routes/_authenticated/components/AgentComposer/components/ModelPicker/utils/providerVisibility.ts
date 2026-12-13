const KIMI_IDS = new Set(["kimi", "kimi-acp", "kimi-code"]);
const CODEX_IDS = new Set(["codex", "codex-acp", "chatgpt"]);

export function isKimiProvider(
	presetId: string,
	iconId?: string | null,
): boolean {
	return KIMI_IDS.has(presetId) || (iconId != null && KIMI_IDS.has(iconId));
}

export function isCodexProvider(
	presetId: string,
	iconId?: string | null,
): boolean {
	return CODEX_IDS.has(presetId) || (iconId != null && CODEX_IDS.has(iconId));
}

export function isDefaultVisibleProvider(
	presetId: string,
	iconId?: string | null,
): boolean {
	return isKimiProvider(presetId, iconId) || isCodexProvider(presetId, iconId);
}

export function filterVisibleAgents<
	T extends { presetId: string; iconId?: string | null },
>(
	agents: readonly T[],
	visiblePresetIds: readonly string[] | null,
	currentPresetId?: string,
): T[] {
	if (visiblePresetIds === null) {
		return agents.filter(
			(agent) =>
				isDefaultVisibleProvider(agent.presetId, agent.iconId) ||
				agent.presetId === currentPresetId,
		);
	}
	const allowed = new Set(visiblePresetIds);
	return agents.filter(
		(agent) =>
			allowed.has(agent.presetId) ||
			(agent.iconId != null && allowed.has(agent.iconId)) ||
			agent.presetId === currentPresetId,
	);
}
