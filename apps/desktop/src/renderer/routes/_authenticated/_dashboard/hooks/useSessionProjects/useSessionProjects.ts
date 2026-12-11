import type { ChatSessionRow, SessionProjectRow } from "@superset/chat-runtime";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export type SessionProject = SessionProjectRow;
export type ProjectSession = ChatSessionRow & {
	runCount?: number;
	live?: boolean;
};

export function useSessionProjects() {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["session-projects", activeHostUrl],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessionProjects.list.query();
		},
		enabled: Boolean(activeHostUrl),
		staleTime: 5_000,
	});
}

export function useProjectSessions(projectId: string) {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["project-sessions", activeHostUrl, projectId],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessions.listByProject.query({
				projectId,
			});
		},
		enabled: Boolean(activeHostUrl && projectId),
	});
}

let openChatRequestSeq = 0;

export function useOpenChatSession() {
	const { activeHostUrl } = useLocalHostService();
	const navigate = useNavigate();
	return useCallback(
		async (session: Pick<ProjectSession, "scopeId" | "sessionId">) => {
			if (!activeHostUrl) return;
			const seq = ++openChatRequestSeq;
			await navigate({
				to: "/workspace/$workspaceId",
				params: { workspaceId: session.scopeId },
			});
			if (seq !== openChatRequestSeq) return;
			await getHostServiceClientByUrl(activeHostUrl).panes.newTab.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				focus: true,
			});
		},
		[activeHostUrl, navigate],
	);
}
