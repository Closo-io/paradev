import { Trans } from "@lingui/react/macro";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { activeChatWorkspaceIdsFromSessions } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarData/filterStandaloneSessionRows";
import {
	type ProjectSession,
	useSessionProjects,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";
import { buildWorkspacesOverview } from "../../utils/buildWorkspacesOverview";
import type { BoardColumnKey } from "../../utils/deriveBoardColumn";
import { ProjectOverviewCard } from "./components/ProjectOverviewCard";
import { StandaloneSessionsSection } from "./components/StandaloneSessionsSection";

interface WorkspacesOverviewProps {
	workspaces: readonly AccessibleV2Workspace[];
	isReady: boolean;
	searchQuery?: string;
	statusFilters?: readonly BoardColumnKey[];
	projectFilters?: readonly string[];
}

export function WorkspacesOverview({
	workspaces,
	isReady,
	searchQuery,
	statusFilters,
	projectFilters,
}: WorkspacesOverviewProps) {
	const { activeHostUrl } = useLocalHostService();
	const sessionProjectsQuery = useSessionProjects();
	const { projects: hostProjects } = useHostProjects();
	const sessionProjects = useMemo(
		() => sessionProjectsQuery.data ?? [],
		[sessionProjectsQuery.data],
	);
	const folderSessionQueries = useQueries({
		queries: sessionProjects.map((project) => ({
			queryKey: ["project-sessions", activeHostUrl, project.id],
			queryFn: () => {
				if (!activeHostUrl) throw new Error("No active host");
				return getHostServiceClientByUrl(
					activeHostUrl,
				).sessions.listByProject.query({ projectId: project.id });
			},
			enabled: Boolean(activeHostUrl),
			staleTime: 5_000,
		})),
	});
	const firstFolderId = sessionProjects[0]?.id;
	const unassignedSessionsQuery = useQuery({
		queryKey: ["project-sessions", activeHostUrl, firstFolderId, "unassigned"],
		queryFn: () => {
			if (!activeHostUrl || !firstFolderId) {
				throw new Error("No active host or session project");
			}
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessions.listByProject.query({
				projectId: firstFolderId,
				includeUnassigned: true,
			});
		},
		enabled: Boolean(activeHostUrl && firstFolderId),
		staleTime: 5_000,
	});
	const projectSessions = useMemo(() => {
		const map = new Map<string, readonly ProjectSession[]>();
		sessionProjects.forEach((project, index) => {
			map.set(project.id, folderSessionQueries[index]?.data ?? []);
		});
		return map;
	}, [sessionProjects, folderSessionQueries]);
	const chatWorkspaceIds = useMemo(
		() =>
			unassignedSessionsQuery.data
				? activeChatWorkspaceIdsFromSessions(unassignedSessionsQuery.data)
				: undefined,
		[unassignedSessionsQuery.data],
	);

	const overview = useMemo(
		() =>
			buildWorkspacesOverview({
				sessionProjects,
				projectSessions,
				hostProjects,
				workspaces,
				chatWorkspaceIds,
				searchQuery,
				statusFilters,
				selectedProjectIds: projectFilters,
			}),
		[
			sessionProjects,
			projectSessions,
			hostProjects,
			workspaces,
			chatWorkspaceIds,
			searchQuery,
			statusFilters,
			projectFilters,
		],
	);

	const loading =
		!isReady ||
		sessionProjectsQuery.isLoading ||
		unassignedSessionsQuery.isLoading ||
		folderSessionQueries.some((query) => query.isLoading);
	if (
		loading &&
		overview.projects.length === 0 &&
		overview.standaloneWorkspaces.length === 0
	) {
		return (
			<div className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
				<Trans>Loading workspaces…</Trans>
			</div>
		);
	}

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
			{overview.projects.length > 0 && (
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
					{overview.projects.map((project) => (
						<ProjectOverviewCard key={project.key} project={project} />
					))}
				</div>
			)}
			<div className={overview.projects.length > 0 ? "mt-6" : undefined}>
				<StandaloneSessionsSection workspaces={overview.standaloneWorkspaces} />
			</div>
		</div>
	);
}
