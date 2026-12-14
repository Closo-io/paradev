import { acpHarnessForPreset } from "@superset/chat/core";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { agentLaunchPreset } from "renderer/hooks/useResolveOpenAsChat";

export function isChatCapableAgent(
	agent: AgentSelectAgent | null | undefined,
): boolean {
	if (!agent) return false;
	return Boolean(acpHarnessForPreset(agentLaunchPreset(agent)));
}

export function pickDefaultAgent<T extends AgentSelectAgent>(
	agents: readonly T[],
	storedId: string | null | undefined,
): T | undefined {
	const runnable = agents.filter((agent) => agent.id !== "superset");
	if (storedId) {
		const remembered = runnable.find((agent) => agent.id === storedId);
		if (remembered) return remembered;
	}
	return (
		runnable.find(
			(agent) =>
				isChatCapableAgent(agent) && agentLaunchPreset(agent) !== "claude",
		) ??
		runnable.find((agent) => agentLaunchPreset(agent) !== "claude") ??
		runnable.find(isChatCapableAgent) ??
		runnable[0]
	);
}
