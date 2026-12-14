import { Trans } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { useQueries, useQuery } from "@tanstack/react-query";
import { FolderPlus, Loader2, MessageSquare, Plus } from "lucide-react";
import { useMemo } from "react";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import {
	useOpenNewSession,
	useOpenNewWorkspace,
} from "renderer/hooks/useOpenNewWorkspace";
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
	const { activeHostUrl, hostServiceStatus } = useLocalHostService();
	const openNewWorkspace = useOpenNewWorkspace();
	const openNewSession = useOpenNewSession();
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

	const isEmpty =
		overview.projects.length === 0 &&
		overview.standaloneWorkspaces.length === 0;
	const hostPending = hostServiceStatus !== "running";
	const failed = [
		sessionProjectsQuery,
		unassignedSessionsQuery,
		...folderSessionQueries,
	].filter((q) => q.isError);
	const filtered =
		!!searchQuery?.trim() ||
		!!statusFilters?.length ||
		!!projectFilters?.length;

	return (
		<div className="mx-auto min-h-0 w-full max-w-[1440px] flex-1 overflow-y-auto px-6 py-5">
			{hostPending && (
				<div className="mb-4 flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
					<SpinningIcon
						icon={Loader2}
						className="size-3.5 animate-spin motion-reduce:animate-none"
						aria-hidden="true"
					/>
					<Trans>Connecting to host…</Trans>
				</div>
			)}
			{failed.length > 0 && (
				<div
					role="alert"
					className="mb-3 flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
				>
					{failed[0]?.error?.message}
					<Button
						size="sm"
						variant="outline"
						onClick={() => {
							for (const query of failed) void query.refetch();
						}}
					>
						<Trans>Try again</Trans>
					</Button>
				</div>
			)}
			{isEmpty && (failed.length > 0 || hostPending) ? null : isEmpty &&
				filtered ? (
				<div className="py-12 text-center text-sm text-muted-foreground">
					<Trans>No results found.</Trans>
				</div>
			) : isEmpty ? (
				<div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border px-6 py-16 text-center">
					<span className="flex size-12 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
						<FolderPlus className="size-5.5" />
					</span>
					<div className="flex max-w-sm flex-col gap-1.5">
						<h2 className="text-base font-semibold text-foreground">
							<Trans>No projects or sessions in this company yet</Trans>
						</h2>
						<p className="text-sm text-muted-foreground">
							<Trans>
								Create a workspace or start a session without a project to get
								started.
							</Trans>
						</p>
					</div>
					<div className="flex items-center gap-2">
						<Button size="sm" onClick={() => openNewWorkspace()}>
							<Plus className="size-3.5" />
							<Trans>Create workspace</Trans>
						</Button>
						<Button
							size="sm"
							variant="outline"
							onClick={() => openNewSession()}
						>
							<MessageSquare className="size-3.5" />
							<Trans>New session</Trans>
						</Button>
					</div>
				</div>
			) : (
				<>
					{overview.projects.length > 0 && (
						<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,430px),1fr))] items-start gap-4">
							{overview.projects.map((project) => (
								<ProjectOverviewCard key={project.key} project={project} />
							))}
						</div>
					)}
					<div className={overview.projects.length > 0 ? "mt-6" : undefined}>
						<StandaloneSessionsSection
							workspaces={overview.standaloneWorkspaces}
						/>
					</div>
				</>
			)}
		</div>
	);
}
