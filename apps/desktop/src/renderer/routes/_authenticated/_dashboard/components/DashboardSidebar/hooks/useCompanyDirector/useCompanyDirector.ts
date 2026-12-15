import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import {
	getHostServiceClientByUrl,
	type HostServiceClient,
} from "renderer/lib/host-service-client";
import {
	type DirectorOverviewSlice,
	type DirectorStatus,
	isMissingHostProcedureError,
	type ProjectLeadStatus,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/utils/directorSidebar";
import {
	SessionOpenError,
	useOpenChatSession,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { reportSessionOpenError } from "renderer/routes/_authenticated/components/SessionOpenErrorDialog";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export interface CompanyDirectorOverview {
	stats: {
		running: number;
		waiting: number;
		unread: number;
		backgroundTasks: number;
	};
	projects: Array<{
		id: string;
		name: string;
		color: string | null;
		iconUrl: string | null;
		leadSessionId: string | null;
		leadWorkspaceId: string | null;
		leadStatus: ProjectLeadStatus;
		runningCount: number;
		waitingCount: number;
		unreadCount: number;
		sessionCount: number;
	}>;
	attention: Array<{
		sessionId: string;
		workspaceId: string;
		projectId: string | null;
		projectName: string | null;
		title: string;
		status: "waiting" | "unread" | "running";
		code: string | null;
		updatedAt: number;
	}>;
	director: DirectorOverviewSlice & {
		pendingRequests?: number;
		goalsForReview?: number;
		sessionId: string | null;
		workspaceId: string | null;
		status: DirectorStatus;
		runningSince?: number | null;
	};
}

export interface CompanyDirectorPlan {
	id: string;
	title: string;
	summary: string;
	status: "proposed" | "applied" | "dismissed" | "undone";
	operations: Array<{ kind: string; label: string; detail?: string }>;
	changeSetId: string | null;
	createdAt: number | string;
}

interface CompanyDirectorRouter {
	get: {
		query: () => Promise<{
			director: {
				sessionId: string;
				workspaceId: string;
				title: string | null;
				status: string;
			} | null;
		}>;
	};
	getOrCreate: {
		mutate: (input: {
			agent?: string;
			title?: string;
		}) => Promise<{ workspaceId: string; sessionId: string; created: boolean }>;
	};
	overview: { query: () => Promise<CompanyDirectorOverview> };
	getPlan: {
		query: (input: { planId: string }) => Promise<CompanyDirectorPlan | null>;
	};
	applyPlan: {
		mutate: (input: {
			planId: string;
		}) => Promise<{ changeSetId: string; applied: number }>;
	};
	dismissPlan: { mutate: (input: { planId: string }) => Promise<{ ok: true }> };
	undoPlan: {
		mutate: (input: {
			planId: string;
		}) => Promise<{ ok: boolean; conflicts: unknown[] }>;
	};
}

export function getCompanyDirectorClient(
	client: HostServiceClient,
): CompanyDirectorRouter {
	return (client as unknown as { companyDirector: CompanyDirectorRouter })
		.companyDirector;
}

export function useCompanyDirectorOverview(followActivity = false) {
	const { activeHostUrl } = useLocalHostService();
	const query = useQuery({
		queryKey: ["company-director-overview", activeHostUrl],
		queryFn: async (): Promise<CompanyDirectorOverview | null> => {
			if (!activeHostUrl) return null;
			try {
				return await getCompanyDirectorClient(
					getHostServiceClientByUrl(activeHostUrl),
				).overview.query();
			} catch (error) {
				if (isMissingHostProcedureError(error)) return null;
				throw error;
			}
		},
		enabled: Boolean(activeHostUrl),
		staleTime: 15_000,
		refetchInterval: (state) =>
			!followActivity || state.state.data === null
				? false
				: state.state.data?.stats.running
					? 5_000
					: 15_000,
		retry: false,
	});

	return {
		overview: query.data ?? null,
		isSupported: query.data != null,
		isLoading: Boolean(activeHostUrl) && query.isLoading,
		refetch: query.refetch,
	};
}

export function useOpenDirector() {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const navigate = useNavigate();

	const queryClient = useQueryClient();
	const openChatSession = useOpenChatSession();

	return useCallback(
		async function openDirector(
			director?: {
				sessionId: string | null;
				workspaceId: string | null;
			} | null,
		): Promise<void> {
			if (director?.sessionId && director.workspaceId) {
				await openChatSession({
					scopeId: director.workspaceId,
					sessionId: director.sessionId,
				});
				return;
			}
			if (!activeHostUrl) {
				toast.error(t({ message: "No active host is connected." }));
				return;
			}
			const client = getHostServiceClientByUrl(activeHostUrl);
			try {
				const created = await getCompanyDirectorClient(
					client,
				).getOrCreate.mutate({ title: t({ message: "Coordinator" }) });
				void Promise.all([
					queryClient.invalidateQueries({
						queryKey: ["company-director-overview", activeHostUrl],
					}),
					queryClient.invalidateQueries({
						queryKey: ["session-projects", activeHostUrl],
					}),
					queryClient.invalidateQueries({
						queryKey: ["project-sessions", activeHostUrl],
					}),
				]);
				const search = {
					sessionId: created.sessionId,
					focusRequestId: crypto.randomUUID(),
				};
				try {
					await navigateToWorkspace(created.workspaceId, navigate, { search });
					await client.panes.newTab.mutate({
						workspaceId: created.workspaceId,
						sessionId: created.sessionId,
						focus: true,
					});
				} catch (error) {
					const code =
						error instanceof SessionOpenError
							? error.code
							: "SESSION_OPEN_FAILED";
					reportSessionOpenError({
						code,
						message: errorMessage(error),
						sessionId: created.sessionId,
						workspaceId: created.workspaceId,
						retry: () => void openDirector(created),
					});
				}
			} catch (error) {
				toast.error(
					t({ message: `Failed to open coordinator: ${errorMessage(error)}` }),
				);
			}
		},
		[activeHostUrl, navigate, openChatSession, queryClient, t],
	);
}
