import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import {
	buildChatSessionOpenSearch,
	type ProjectSession,
	type SessionProject,
	startChatSessionOpen,
	useOpenChatSession,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export function useOpenProjectLead() {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const openChatSession = useOpenChatSession();
	const [pendingProjectId, setPendingProjectId] = useState<string | null>(null);

	const openProjectLead = useCallback(
		async (project: SessionProject, sessions: readonly ProjectSession[]) => {
			if (!activeHostUrl || pendingProjectId) return;
			const client = getHostServiceClientByUrl(activeHostUrl);
			const existing = project.leadSessionId
				? sessions.find(
						(session) => session.sessionId === project.leadSessionId,
					)
				: undefined;
			if (existing) {
				try {
					await openChatSession(existing);
				} catch (error) {
					toast.error(
						t({ message: `Failed to open lead: ${errorMessage(error)}` }),
					);
				}
				return;
			}

			setPendingProjectId(project.id);
			try {
				const configs = await client.settings.agentConfigs.list.query();
				const agent = configs[0]?.id ?? "claude";
				const created = await client.sessionProjects.createLead.mutate({
					projectId: project.id,
					agent,
					title: `${t({ message: "Project lead" })} — ${project.name}`,
				});
				void queryClient.invalidateQueries({
					queryKey: ["session-projects", activeHostUrl],
				});
				void queryClient.invalidateQueries({
					queryKey: ["project-sessions", activeHostUrl, project.id],
				});
				await startChatSessionOpen({
					workspaceId: created.workspaceId,
					sessionId: created.sessionId,
					navigate: () =>
						navigateToWorkspace(created.workspaceId, navigate, {
							search: buildChatSessionOpenSearch(created.sessionId),
						}),
					openTab: () =>
						client.panes.newTab.mutate({
							workspaceId: created.workspaceId,
							sessionId: created.sessionId,
							focus: true,
						}),
				});
			} catch (error) {
				toast.error(
					t({ message: `Failed to create lead: ${errorMessage(error)}` }),
				);
			} finally {
				setPendingProjectId(null);
			}
		},
		[
			activeHostUrl,
			navigate,
			openChatSession,
			pendingProjectId,
			queryClient,
			t,
		],
	);

	return { openProjectLead, pendingProjectId };
}
