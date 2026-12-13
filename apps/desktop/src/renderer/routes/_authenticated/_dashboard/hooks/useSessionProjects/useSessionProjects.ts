import { useLingui } from "@lingui/react/macro";
import type { ChatSessionRow, SessionProjectRow } from "@superset/chat-runtime";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export type SessionProject = SessionProjectRow;
export type ProjectSession = ChatSessionRow & {
	runCount?: number;
	live?: boolean;
	hasUserMessages?: boolean;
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

export function startChatSessionOpen(input: {
	navigate: () => Promise<unknown>;
	openTab: () => Promise<unknown>;
}): Promise<unknown[]> {
	return Promise.all([input.navigate(), input.openTab()]);
}

export function useOpenChatSession() {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const navigate = useNavigate();
	return useCallback(
		async (session: Pick<ProjectSession, "scopeId" | "sessionId">) => {
			if (!activeHostUrl) return;
			const seq = ++openChatRequestSeq;
			const client = getHostServiceClientByUrl(activeHostUrl);
			try {
				await startChatSessionOpen({
					navigate: () =>
						navigate({
							to: "/workspace/$workspaceId",
							params: { workspaceId: session.scopeId },
						}),
					openTab: () =>
						client.panes.newTab.mutate({
							workspaceId: session.scopeId,
							sessionId: session.sessionId,
							focus: true,
						}),
				});
				if (seq !== openChatRequestSeq) return;
			} catch (error) {
				if (seq !== openChatRequestSeq) return;
				toast.error(
					t({ message: `Failed to open chat: ${errorMessage(error)}` }),
				);
			}
		},
		[activeHostUrl, navigate, t],
	);
}
