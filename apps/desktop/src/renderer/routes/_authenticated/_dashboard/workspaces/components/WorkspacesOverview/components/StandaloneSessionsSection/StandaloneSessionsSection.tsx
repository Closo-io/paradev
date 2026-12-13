import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { useNavigate } from "@tanstack/react-router";
import { FolderInput, MessageSquare, MoveRight } from "lucide-react";
import { useMoveSessionToProject } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useMoveSessionToProject";
import { useSessionProjects } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { navigateToWorkspace } from "../../../../../utils/workspace-navigation";
import type { AccessibleV2Workspace } from "../../../../hooks/useAccessibleWorkspaces";
import { WorkspaceStateGlyph } from "../../../WorkspaceStateGlyph";

export function StandaloneSessionsSection({
	workspaces,
}: {
	workspaces: readonly AccessibleV2Workspace[];
}) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const projectsQuery = useSessionProjects();
	const moveToProject = useMoveSessionToProject();
	const projects = projectsQuery.data ?? [];

	return (
		<section
			aria-label={t({ message: "Sessions without a project" })}
			className="rounded-xl border border-border bg-card p-4 shadow-sm"
		>
			<header className="mb-3 flex items-center gap-2.5">
				<span className="flex size-8 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
					<MessageSquare className="size-4.5" />
				</span>
				<h2 className="text-base font-semibold">
					<Trans>Sessions without a project</Trans>
				</h2>
				<span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
					{workspaces.length}
				</span>
			</header>

			{workspaces.length === 0 ? (
				<p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
					<Trans>
						No standalone sessions yet. Sessions you start without a project
						will appear here.
					</Trans>
				</p>
			) : (
				<div className="divide-y divide-border/60">
					{workspaces.map((workspace) => (
						<div
							key={workspace.id}
							className="flex items-center gap-2 rounded-md px-1 py-1 transition-colors hover:bg-fill-hover"
						>
							<button
								type="button"
								onClick={() => void navigateToWorkspace(workspace.id, navigate)}
								className="flex min-w-0 flex-1 items-center gap-2.5 rounded-sm px-2 py-1.5 text-left"
							>
								<WorkspaceStateGlyph workspace={workspace} />
								<span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground/90">
									{workspace.name}
								</span>
								<span className="shrink-0 text-xs text-muted-foreground">
									{workspace.hostName}
								</span>
								<span className="shrink-0 text-xs text-muted-foreground">
									{formatRelativeTime(
										workspace.lastAgentEventAt ?? workspace.createdAt,
									)}
								</span>
							</button>
							{workspace.hostType !== "cloud" && projects.length > 0 && (
								<DropdownMenu modal={false}>
									<DropdownMenuTrigger asChild>
										<button
											type="button"
											aria-label={t({
												message: `Move ${workspace.name} to project`,
											})}
											title={t({ message: "Move to project" })}
											className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-fill-selected hover:text-foreground"
										>
											<FolderInput className="size-4" />
										</button>
									</DropdownMenuTrigger>
									<DropdownMenuContent align="end">
										{projects.map((project) => (
											<DropdownMenuItem
												key={project.id}
												onSelect={() =>
													void moveToProject(workspace.id, project.id)
												}
											>
												<MoveRight className="mr-2 size-3.5" />
												{project.name}
											</DropdownMenuItem>
										))}
									</DropdownMenuContent>
								</DropdownMenu>
							)}
						</div>
					))}
				</div>
			)}
		</section>
	);
}
