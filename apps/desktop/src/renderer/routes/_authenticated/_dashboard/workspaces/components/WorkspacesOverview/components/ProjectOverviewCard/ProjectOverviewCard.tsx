import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Bot, ChevronRight, Compass } from "lucide-react";
import { useState } from "react";
import { SessionElapsed } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/components/DashboardSidebarProjectSection/components/SessionElapsed";
import { SessionStatusDot } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/components/DashboardSidebarProjectSection/components/SessionProjectTree/components/SessionStatusDot";
import { TaskProjectIcon } from "renderer/routes/_authenticated/_dashboard/components/TaskProjectIcon";
import { useOpenProjectLead } from "renderer/routes/_authenticated/_dashboard/hooks/useOpenProjectLead";
import {
	type ProjectSession,
	useOpenChatSession,
	useProjectSessions,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { leadTitle } from "renderer/routes/_authenticated/_dashboard/utils/leadTitle";
import {
	paginateSessionChildren,
	SESSION_CHILDREN_PAGE_SIZE,
	type SessionTreeNode,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceActivityMenu/components/SessionHistoryMenu/sessionTree";
import { navigateToWorkspace } from "../../../../../utils/workspace-navigation";
import { useWorkspacesFilterStore } from "../../../../stores/workspacesFilterStore";
import type { OverviewProject } from "../../../../utils/buildWorkspacesOverview";
import { WorkspaceProjectIcon } from "../../../WorkspaceProjectIcon";
import { WorkspaceStateGlyph } from "../../../WorkspaceStateGlyph";

function OverviewSessionNode({
	node,
	depth,
	openChatSession,
}: {
	node: SessionTreeNode<ProjectSession>;
	depth: number;
	openChatSession: (session: ProjectSession) => Promise<void>;
}) {
	const { t } = useLingui();
	const [expanded, setExpanded] = useState(false);
	const [visibleCount, setVisibleCount] = useState(SESSION_CHILDREN_PAGE_SIZE);
	const hasChildren = node.children.length > 0;
	const { items: visibleChildren, remaining } = paginateSessionChildren(
		node.children,
		visibleCount,
	);

	return (
		<div>
			<div
				className="flex w-full items-center gap-1.5 rounded-md px-1 py-1 transition-colors hover:bg-fill-hover"
				style={{ paddingLeft: `${4 + Math.min(depth, 3) * 14}px` }}
			>
				{hasChildren ? (
					<button
						type="button"
						aria-label={
							expanded
								? t({ message: "Collapse" })
								: t({
										message: `Expand sub-sessions (${node.children.length})`,
									})
						}
						aria-expanded={expanded}
						onClick={() => setExpanded((value) => !value)}
						className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-fill-selected"
					>
						<ChevronRight
							className={cn(
								"size-3 transition-transform",
								expanded && "rotate-90",
							)}
						/>
					</button>
				) : (
					<span className="size-4 shrink-0" />
				)}
				<button
					type="button"
					onClick={() => void openChatSession(node)}
					className="flex min-w-0 flex-1 items-center gap-2.5 rounded-sm py-0.5 text-left"
				>
					{!node.runningSince && <SessionStatusDot session={node} />}
					<span className="min-w-0 flex-1 truncate text-sm text-foreground/90">
						{node.title ?? node.sessionId}
					</span>
					{hasChildren && (
						<span className="shrink-0 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
							{node.children.length}
						</span>
					)}
					<span className="shrink-0 text-xs text-muted-foreground">
						{node.runningSince ? (
							<SessionElapsed start={node.runningSince} />
						) : (
							formatRelativeTime(node.updatedAt)
						)}
					</span>
				</button>
			</div>
			{expanded && (
				<div>
					{visibleChildren.map((child) => (
						<OverviewSessionNode
							key={child.sessionId}
							node={child}
							depth={depth + 1}
							openChatSession={openChatSession}
						/>
					))}
					{remaining > 0 && (
						<button
							type="button"
							onClick={() =>
								setVisibleCount((count) => count + SESSION_CHILDREN_PAGE_SIZE)
							}
							className="flex h-6 w-full items-center rounded-sm px-2 text-xs text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
							style={{ paddingLeft: `${22 + Math.min(depth + 1, 3) * 14}px` }}
						>
							<Trans>Show 10 more · {remaining} left</Trans>
						</button>
					)}
				</div>
			)}
		</div>
	);
}

export function ProjectOverviewCard({ project }: { project: OverviewProject }) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const openChatSession = useOpenChatSession();
	const { openProjectLead, pendingProjectId } = useOpenProjectLead();
	const folderSessionsQuery = useProjectSessions(
		project.kind === "folder" ? project.key : "",
	);
	const setViewMode = useWorkspacesFilterStore((state) => state.setViewMode);
	const setProjectFilters = useWorkspacesFilterStore(
		(state) => state.setProjectFilters,
	);

	const openProject = () => {
		if (project.kind === "folder") {
			void navigate({
				to: "/session-projects/$projectId",
				params: { projectId: project.key },
			});
			return;
		}
		if (project.hostProjectId) {
			setProjectFilters([project.hostProjectId]);
			setViewMode("list");
		}
	};

	const isLeadPending =
		project.sessionProject != null &&
		pendingProjectId === project.sessionProject.id;

	return (
		<section
			aria-label={project.name}
			className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4"
		>
			<header className="flex items-center gap-3">
				{project.iconUrl ? (
					<WorkspaceProjectIcon
						projectName={project.name}
						iconUrl={project.iconUrl}
						size="md"
						className="size-8 text-sm"
					/>
				) : (
					<span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted">
						<TaskProjectIcon
							color={project.color}
							icon={project.icon}
							className="size-4.5"
						/>
					</span>
				)}
				<div className="min-w-0 flex-1">
					<button
						type="button"
						onClick={openProject}
						className="block max-w-full truncate text-left text-[15px] font-semibold text-foreground transition-colors hover:text-primary"
					>
						{project.name}
					</button>
					<div className="text-xs text-muted-foreground">
						{project.kind === "folder" ? (
							<Trans>
								{project.activeSessions} active · {project.totalSessions}{" "}
								sessions
							</Trans>
						) : (
							<Plural
								value={project.workspaces.length}
								one="# workspace"
								other="# workspaces"
							/>
						)}
					</div>
				</div>
			</header>

			{project.sessionProject ? (
				project.lead ? (
					<button
						type="button"
						onClick={() => {
							const lead = project.lead;
							if (lead) void openChatSession(lead);
						}}
						className={cn(
							"flex w-full items-center gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-left transition-colors hover:bg-fill-hover motion-reduce:transition-none",
						)}
					>
						<span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
							<Bot className="size-4.5" />
						</span>
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="text-xs font-medium text-muted-foreground">
								<Trans>Project lead</Trans>
							</span>
							<span className="truncate text-sm font-medium text-foreground">
								{leadTitle(
									project.lead.title ?? project.name,
									t({ message: "Project lead" }),
								)}
							</span>
						</span>
						{project.lead.runningSince ? (
							<SessionElapsed start={project.lead.runningSince} />
						) : (
							<SessionStatusDot session={project.lead} />
						)}
					</button>
				) : (
					<Button
						variant="outline"
						disabled={isLeadPending}
						onClick={() => {
							const folder = project.sessionProject;
							if (folder) {
								void openProjectLead(folder, folderSessionsQuery.data ?? []);
							}
						}}
						className="w-full justify-start border-dashed text-muted-foreground"
					>
						<Compass className="size-4" />
						{isLeadPending ? (
							<Trans>Creating lead…</Trans>
						) : (
							<Trans>Assign project lead</Trans>
						)}
					</Button>
				)
			) : null}

			{project.kind === "folder" ? (
				<div className="flex flex-col gap-0.5">
					{project.recentSessionNodes.map((node) => (
						<OverviewSessionNode
							key={node.sessionId}
							node={node}
							depth={0}
							openChatSession={openChatSession}
						/>
					))}
					{project.recentSessionNodes.length === 0 && (
						<p className="px-2 py-1 text-xs text-muted-foreground">
							<Trans>No recent sessions</Trans>
						</p>
					)}
				</div>
			) : (
				<div className="flex flex-col gap-0.5">
					{project.workspaces.slice(0, 5).map((workspace) => (
						<button
							key={workspace.id}
							type="button"
							onClick={() => void navigateToWorkspace(workspace.id, navigate)}
							className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-fill-hover"
						>
							<WorkspaceStateGlyph workspace={workspace} />
							<span className="min-w-0 flex-1 truncate text-sm text-foreground/90">
								{workspace.name}
							</span>
							<span className="shrink-0 text-xs text-muted-foreground">
								{formatRelativeTime(
									workspace.lastAgentEventAt ?? workspace.createdAt,
								)}
							</span>
						</button>
					))}
				</div>
			)}

			<footer className="mt-auto border-t border-border/60 pt-2">
				<button
					type="button"
					onClick={openProject}
					className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
				>
					{project.kind === "folder" ? (
						<Trans>All sessions ({project.totalSessions})</Trans>
					) : (
						<Trans>All workspaces ({project.workspaces.length})</Trans>
					)}
					<ArrowRight className="size-3.5" />
				</button>
			</footer>
		</section>
	);
}
