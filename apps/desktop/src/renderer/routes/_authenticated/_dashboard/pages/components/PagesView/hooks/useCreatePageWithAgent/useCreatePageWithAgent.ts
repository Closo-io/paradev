import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAgentChoices } from "renderer/hooks/useAgentChoices";
import {
	agentLaunchPreset,
	useResolveOpenAsChat,
} from "renderer/hooks/useResolveOpenAsChat";
import { buildPageAgentPrompt } from "renderer/routes/_authenticated/_dashboard/utils/pageAgentPrompt";
import { AGENT_STORAGE_KEY } from "renderer/routes/_authenticated/components/DashboardNewWorkspaceModal/components/DashboardNewWorkspaceForm/PromptGroup/types";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useWorkspaceCreates } from "renderer/stores/workspace-creates";
import {
	isChatCapableAgent,
	pickDefaultAgent,
} from "renderer/utils/agentSelection";

export interface CreatePageWithAgentOptions {
	projectId?: string | null;
	projectName?: string | null;
	initialBrief?: string;
}

function readStoredAgentId(): string | null {
	if (typeof window === "undefined") return null;
	return window.localStorage.getItem(AGENT_STORAGE_KEY);
}

export function useCreatePageWithAgent(
	options: CreatePageWithAgentOptions = {},
) {
	const { projectId = null, projectName = null, initialBrief } = options;
	const { t } = useLingui();
	const navigate = useNavigate();
	const { machineId, activeHostUrl, hostServiceStatus } = useLocalHostService();
	const { agents: agentChoices, isFetched: agentsFetched } =
		useAgentChoices(activeHostUrl);
	const { submit: submitWorkspaceCreate } = useWorkspaceCreates();
	const resolveOpenAsChat = useResolveOpenAsChat();
	const [creatingWithAgent, setCreatingWithAgent] = useState(false);

	const agents = useMemo(
		() => agentChoices.filter((agent) => agent.id !== "superset"),
		[agentChoices],
	);
	const [selectedAgentId, setSelectedAgentIdState] = useState<string | null>(
		() => readStoredAgentId(),
	);
	const selectedAgent = useMemo(
		() => agents.find((agent) => agent.id === selectedAgentId) ?? null,
		[agents, selectedAgentId],
	);

	useEffect(() => {
		if (!agentsFetched) return;
		const next = pickDefaultAgent(
			agents,
			selectedAgentId ?? readStoredAgentId(),
		);
		if (next && next.id !== selectedAgentId) {
			setSelectedAgentIdState(next.id);
		} else if (!next && selectedAgentId !== null) {
			setSelectedAgentIdState(null);
		}
	}, [agents, agentsFetched, selectedAgentId]);

	const setSelectedAgentId = useCallback((next: string) => {
		setSelectedAgentIdState(next);
		if (typeof window !== "undefined") {
			window.localStorage.setItem(AGENT_STORAGE_KEY, next);
		}
	}, []);

	const isReady =
		!!activeHostUrl && hostServiceStatus === "running" && agentsFetched;

	const handleCreateWithAgent = useCallback(
		async (agentId?: string) => {
			if (creatingWithAgent || !isReady) return;
			if (!machineId) {
				toast.error(
					t({
						message: "Host service is not running",
					}),
				);
				return;
			}
			const choice =
				(agentId ? agents.find((agent) => agent.id === agentId) : undefined) ??
				selectedAgent ??
				pickDefaultAgent(agents, readStoredAgentId());
			if (!choice) {
				toast.error(
					t({
						message: "No terminal agent is configured on this device",
					}),
				);
				return;
			}
			setSelectedAgentId(choice.id);
			setCreatingWithAgent(true);
			try {
				const openAsChat = await resolveOpenAsChat(agentLaunchPreset(choice));
				const { workspaceId, completed } = submitWorkspaceCreate({
					hostId: machineId,
					snapshot: {
						id: crypto.randomUUID(),
						projectId: projectId ?? null,
						...(initialBrief
							? { name: initialBrief.split("\n")[0]?.slice(0, 80) || undefined }
							: {}),
						agents: [
							{
								agent: choice.id,
								prompt: buildPageAgentPrompt(initialBrief, projectName),
								...(openAsChat ? { surface: "chat" as const } : {}),
							},
						],
					},
				});
				// The store shows creation failures on the optimistic sidebar row; this
				// just re-arms the button if the user navigates back.
				void completed.finally(() => setCreatingWithAgent(false));
				navigate({
					to: "/workspace/$workspaceId",
					params: { workspaceId },
				}).catch((error) => {
					console.error(
						"[CreatePageWithAgent] failed to open workspace",
						error,
					);
				});
			} catch (error) {
				setCreatingWithAgent(false);
				console.error("[CreatePageWithAgent] failed to launch agent", error);
			}
		},
		[
			agents,
			creatingWithAgent,
			initialBrief,
			isReady,
			machineId,
			navigate,
			projectId,
			projectName,
			resolveOpenAsChat,
			selectedAgent,
			setSelectedAgentId,
			submitWorkspaceCreate,
			t,
		],
	);

	return {
		agents,
		selectedAgentId: selectedAgent?.id ?? null,
		setSelectedAgentId,
		selectedAgentSupportsChat: isChatCapableAgent(selectedAgent),
		creatingWithAgent: creatingWithAgent || !isReady,
		handleCreateWithAgent,
	};
}
