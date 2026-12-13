import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { getRouteApi } from "@tanstack/react-router";
import {
	Activity,
	CircleHelp,
	GitBranch,
	ListTree,
	MessageSquare,
} from "lucide-react";
import { useMemo } from "react";
import {
	type ProjectSession,
	useOpenChatSession,
	useProjectSessions,
	useSessionProjects,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { buildSessionTree } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceActivityMenu/components/SessionHistoryMenu/sessionTree";
import { ProjectAutomations } from "../ProjectAutomations";
import { ProjectDashboardHeader } from "../ProjectDashboardHeader";
import { ProjectLeadReport } from "../ProjectLeadReport";
import { SessionProjectHygiene } from "../SessionProjectHygiene";
import { SessionProjectDashboardSkeleton } from "./SessionProjectDashboardSkeleton";

const routeApi = getRouteApi(
	"/_authenticated/_dashboard/session-projects/$projectId/",
);

function repositoryLabel(repositoryPath: string): string {
	const parts = repositoryPath.split("/").filter(Boolean);
	return parts[parts.length - 1] ?? repositoryPath;
}

function StatusDot({ status }: { status: ProjectSession["status"] }) {
	const color =
		status === "running" || status === "starting"
			? "bg-emerald-500"
			: status === "awaiting_input"
				? "bg-amber-500"
				: "bg-muted-foreground/40";
	return <span className={`size-2 shrink-0 rounded-full ${color}`} />;
}

export function SessionProjectDashboard() {
	const { projectId } = routeApi.useParams();
	const projectsQuery = useSessionProjects();
	const sessionsQuery = useProjectSessions(projectId);
	const openChatSession = useOpenChatSession();

	const project = projectsQuery.data?.find((item) => item.id === projectId);
	const sessions = useMemo(
		() => sessionsQuery.data ?? [],
		[sessionsQuery.data],
	);
	const roots = useMemo(() => buildSessionTree(sessions), [sessions]);
	const openSessions = useMemo(
		() => sessions.filter((session) => !session.closedByUser),
		[sessions],
	);

	const running = openSessions.filter(
		(session) => session.status === "running" || session.status === "starting",
	);
	const awaiting = openSessions.filter(
		(session) => session.status === "awaiting_input",
	);
	const subSessionCount = Math.max(0, sessions.length - roots.length);

	if (
		projectsQuery.isLoading ||
		(Boolean(project) && sessionsQuery.isLoading && !sessionsQuery.data)
	) {
		return <SessionProjectDashboardSkeleton />;
	}

	if (!project) {
		return (
			<main className="p-6 text-sm text-muted-foreground">
				<Trans>Project not found.</Trans>
			</main>
		);
	}

	const stats = [
		{
			id: "running",
			label: <Trans>In progress</Trans>,
			value: running.length,
			icon: Activity,
			tone: "text-emerald-500",
		},
		{
			id: "awaiting",
			label: <Trans>Waiting for answer</Trans>,
			value: awaiting.length,
			icon: CircleHelp,
			tone: "text-amber-500",
		},
		{
			id: "total",
			label: <Trans>Total sessions</Trans>,
			value: sessions.length,
			icon: ListTree,
			tone: "text-muted-foreground",
		},
		{
			id: "repositories",
			label: <Trans>Repositories</Trans>,
			value: project.repositoryPaths.length,
			icon: GitBranch,
			tone: "text-muted-foreground",
		},
	];

	return (
		<main className="flex h-full flex-col gap-5 overflow-y-auto p-6">
			<ProjectDashboardHeader project={project} />

			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{stats.map((stat) => (
					<div
						key={stat.id}
						className="flex items-center gap-3 rounded-lg border bg-card p-3.5"
					>
						<stat.icon className={`size-4.5 shrink-0 ${stat.tone}`} />
						<div className="min-w-0">
							<div className="text-xl font-semibold tabular-nums leading-none">
								{stat.value}
							</div>
							<div className="mt-1 truncate text-xs text-muted-foreground">
								{stat.label}
							</div>
						</div>
					</div>
				))}
			</div>

			<div className="grid items-start gap-4 xl:grid-cols-2">
				<div className="flex flex-col gap-4">
					<ProjectLeadReport project={project} sessions={sessions} />

					<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
						<div className="flex items-center justify-between">
							<h2 className="flex items-center gap-2 text-sm font-semibold">
								<CircleHelp className="size-4 text-amber-500" />
								<Trans>Sessions waiting for input</Trans>
							</h2>
							<Badge variant="secondary">{awaiting.length}</Badge>
						</div>
						{awaiting.length === 0 ? (
							<p className="text-sm text-muted-foreground">
								<Trans>
									No sessions are waiting for your answer right now.
								</Trans>
							</p>
						) : (
							<ul className="flex flex-col gap-0.5">
								{awaiting.map((session) => (
									<li key={session.sessionId}>
										<button
											type="button"
											onClick={() => void openChatSession(session)}
											className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent"
										>
											<StatusDot status={session.status} />
											<span className="min-w-0 flex-1 truncate">
												{session.title ?? session.sessionId}
											</span>
										</button>
									</li>
								))}
							</ul>
						)}
					</section>

					<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
						<h2 className="flex items-center gap-2 text-sm font-semibold">
							<MessageSquare className="size-4 text-muted-foreground" />
							<Trans>Recent sessions</Trans>
						</h2>
						{roots.length === 0 ? (
							<p className="text-sm text-muted-foreground">
								<Trans>No sessions in this project yet.</Trans>
							</p>
						) : (
							<ul className="flex flex-col gap-0.5">
								{roots.slice(0, 8).map((node) => (
									<li key={node.sessionId}>
										<button
											type="button"
											onClick={() => void openChatSession(node)}
											className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent"
										>
											<StatusDot status={node.status} />
											<span className="min-w-0 flex-1 truncate">
												{node.title ?? node.sessionId}
											</span>
											{node.children.length > 0 && (
												<span className="shrink-0 text-xs text-muted-foreground">
													+{node.children.length}
												</span>
											)}
										</button>
									</li>
								))}
							</ul>
						)}
						{subSessionCount > 0 && (
							<p className="text-xs text-muted-foreground">
								<Trans>Including nested sub-sessions:</Trans> {subSessionCount}
							</p>
						)}
					</section>
				</div>

				<div className="flex flex-col gap-4">
					<ProjectAutomations project={project} sessions={sessions} />

					<SessionProjectHygiene projectId={project.id} />

					<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
						<h2 className="flex items-center gap-2 text-sm font-semibold">
							<GitBranch className="size-4 text-muted-foreground" />
							<Trans>Project repositories</Trans>
						</h2>
						{project.repositoryPaths.length === 0 ? (
							<p className="text-sm text-muted-foreground">
								<Trans>No repositories connected.</Trans>
							</p>
						) : (
							<ul className="flex flex-col gap-1.5">
								{project.repositoryPaths.map((repositoryPath) => (
									<li
										key={repositoryPath}
										className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2"
									>
										<GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
										<div className="min-w-0">
											<div className="truncate text-sm font-medium">
												{repositoryLabel(repositoryPath)}
											</div>
											<div className="truncate text-xs text-muted-foreground">
												{repositoryPath}
											</div>
										</div>
									</li>
								))}
							</ul>
						)}
					</section>
				</div>
			</div>
		</main>
	);
}
