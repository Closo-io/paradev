import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { Skeleton } from "@superset/ui/skeleton";
import { useNavigate } from "@tanstack/react-router";
import { Clock, Plus } from "lucide-react";
import { useMemo } from "react";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import type {
	ProjectSession,
	SessionProject,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";

export function ProjectAutomations({
	project,
	sessions,
}: {
	project: SessionProject;
	sessions: readonly ProjectSession[];
}) {
	const navigate = useNavigate();
	const { projects: hostProjects } = useHostProjects();
	const automationsQuery = cloudTrpc.automation.list.useQuery(undefined, {
		placeholderData: (previous) => previous,
	});

	const repoProjectIds = useMemo(() => {
		const paths = new Set(project.repositoryPaths);
		return new Set(
			hostProjects
				.filter((item) => item.repoPath != null && paths.has(item.repoPath))
				.map((item) => item.projectKey),
		);
	}, [hostProjects, project.repositoryPaths]);

	const workspaceIds = useMemo(
		() => new Set(sessions.map((session) => session.scopeId)),
		[sessions],
	);

	const automations = useMemo(
		() =>
			(automationsQuery.data ?? []).filter(
				(automation) =>
					(automation.v2ProjectId != null &&
						repoProjectIds.has(automation.v2ProjectId)) ||
					(automation.v2WorkspaceId != null &&
						workspaceIds.has(automation.v2WorkspaceId)),
			),
		[automationsQuery.data, repoProjectIds, workspaceIds],
	);

	return (
		<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
			<div className="flex items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<Clock className="size-4 text-muted-foreground" />
					<h2 className="text-sm font-semibold">
						<Trans>Automations</Trans> ({automations.length})
					</h2>
				</div>
				<Button
					variant="ghost"
					size="sm"
					onClick={() => navigate({ to: "/automations" })}
				>
					<Plus className="mr-1 size-3.5" />
					<Trans>New</Trans>
				</Button>
			</div>

			{automationsQuery.isLoading ? (
				<div className="flex flex-col gap-2">
					<Skeleton className="h-11 w-full rounded-md" />
					<Skeleton className="h-11 w-full rounded-md" />
				</div>
			) : automations.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					<Trans>
						No automations linked to this project's repositories or sessions
						yet.
					</Trans>
				</p>
			) : (
				<ul className="flex flex-col gap-1">
					{automations.map((automation) => (
						<li key={automation.id}>
							<button
								type="button"
								onClick={() =>
									navigate({
										to: "/automations/$automationId",
										params: { automationId: automation.id },
									})
								}
								className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent"
							>
								<div className="min-w-0 flex-1">
									<div className="truncate text-sm font-medium">
										{automation.name}
									</div>
									<div className="truncate text-xs text-muted-foreground">
										{automation.scheduleText ?? (
											<Trans>Manual or event trigger</Trans>
										)}
									</div>
								</div>
								<Badge variant={automation.enabled ? "secondary" : "outline"}>
									{automation.enabled ? (
										<Trans>Active</Trans>
									) : (
										<Trans>Paused</Trans>
									)}
								</Badge>
							</button>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
