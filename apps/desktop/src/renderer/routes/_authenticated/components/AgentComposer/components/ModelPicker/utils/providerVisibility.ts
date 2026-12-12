const KIMI_IDS = new Set(["kimi", "kimi-acp", "kimi-code"]);

export function isKimiProvider(
	presetId: string,
	iconId?: string | null,
): boolean {
	return KIMI_IDS.has(presetId) || (iconId != null && KIMI_IDS.has(iconId));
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
				isKimiProvider(agent.presetId, agent.iconId) ||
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
