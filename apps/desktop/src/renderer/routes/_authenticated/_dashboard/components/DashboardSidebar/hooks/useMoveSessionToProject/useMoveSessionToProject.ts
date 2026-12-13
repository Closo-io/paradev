import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

interface OrganizableSession {
	sessionId: string;
	parentSessionId: string | null;
	sessionKind?: string;
	relationType?: string;
}

export function pickRootChatSession<T extends OrganizableSession>(
	sessions: readonly T[],
): T | null {
	return (
		sessions.find(
			(session) =>
				session.parentSessionId === null &&
				(session.sessionKind ?? "dialog") === "dialog" &&
				session.relationType !== "archive",
		) ?? null
	);
}

export function useMoveSessionToProject() {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();

	return useCallback(
		async (workspaceId: string, projectId: string) => {
			if (!activeHostUrl) return false;
			const client = getHostServiceClientByUrl(activeHostUrl);
			try {
				const sessions = await client.sessions.list.query({
					workspaceId,
					limit: 200,
				});
				const root = pickRootChatSession(sessions);
				if (!root) {
					throw new Error("No root chat session in workspace");
				}
				await client.sessions.organize.mutate({
					workspaceId,
					sessionId: root.sessionId,
					projectId,
					parentSessionId: null,
				});
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: ["project-sessions"] }),
					queryClient.invalidateQueries({ queryKey: ["session-projects"] }),
				]);
				return true;
			} catch (error) {
				toast.error(
					t({
						message: `Failed to move session to project: ${errorMessage(error)}`,
					}),
				);
				return false;
			}
		},
		[activeHostUrl, queryClient, t],
	);
}
