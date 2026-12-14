import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Badge } from "@superset/ui/badge";
import { Folder, GitBranch, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { SessionProjectLead } from "renderer/routes/_authenticated/_dashboard/components/SessionProjectLead";
import {
	type ProjectSession,
	type SessionProject,
	useOpenChatSession,
	useProjectSessions,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import {
	buildSessionTree,
	type SessionTreeNode,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceActivityMenu/components/SessionHistoryMenu/sessionTree";

const PREVIEW_ROOTS = 5;

function repositoryLabel(repositoryPath: string): string {
	const parts = repositoryPath.split("/").filter(Boolean);
	return parts[parts.length - 1] ?? repositoryPath;
}

function countNodes(node: SessionTreeNode<ProjectSession>): number {
	return (
		1 +
		node.children.reduce(
			(sum: number, child: SessionTreeNode<ProjectSession>) =>
				sum + countNodes(child),
			0,
		)
	);
}

export function TechLeadProjectCard({ project }: { project: SessionProject }) {
	const sessionsQuery = useProjectSessions(project.id);
	const openChatSession = useOpenChatSession();
	const [showAll, setShowAll] = useState(false);

	const sessions = useMemo(
		() => sessionsQuery.data ?? [],
		[sessionsQuery.data],
	);
	const { t } = useLingui();
	const [search, setSearch] = useState("");
	const query = search.trim().toLocaleLowerCase();
	const dialogs = useMemo(
		() =>
			sessions.filter(
				(row) =>
					row.sessionId !== project.leadSessionId &&
					row.sessionKind !== "agent_run" &&
					row.sessionKind !== "project_lead" &&
					row.relationType !== "archive",
			),
		[sessions, project.leadSessionId],
	);
	const roots = useMemo(
		() =>
			buildSessionTree(
				dialogs.filter(
					(row) => !query || row.title?.toLocaleLowerCase().includes(query),
				),
			).sort((a, b) => b.updatedAt - a.updatedAt),
		[dialogs, query],
	);
	const visibleRoots = showAll ? roots : roots.slice(0, PREVIEW_ROOTS);

	return (
		<section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-5">
			<header className="flex items-start gap-2.5">
				<div className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/40">
					<Folder className="size-4 text-muted-foreground" />
				</div>
				<div className="min-w-0">
					<h2 className="truncate text-[15px] font-semibold">{project.name}</h2>
					<p
						className="truncate text-xs text-muted-foreground"
						title={project.path}
					>
						{project.path}
					</p>
				</div>
			</header>

			{sessionsQuery.isLoading ? (
				<output className="text-sm text-muted-foreground">
					<Trans>Loading…</Trans>
				</output>
			) : sessionsQuery.isError ? (
				<div role="alert">
					{errorMessage(sessionsQuery.error)}{" "}
					<button
						type="button"
						className="text-primary"
						onClick={() => void sessionsQuery.refetch()}
					>
						<Trans>Try again</Trans>
					</button>
				</div>
			) : (
				<>
					<SessionProjectLead
						project={project}
						sessions={sessions}
						variant="card"
					/>

					<div>
						<div className="mb-1.5 text-xs font-medium text-muted-foreground">
							<Trans>Repositories</Trans>
						</div>
						{project.repositoryPaths.length === 0 ? (
							<div className="text-xs text-muted-foreground">
								<Trans>No repositories connected</Trans>
							</div>
						) : (
							<div className="flex flex-wrap gap-1.5">
								{project.repositoryPaths.map((repositoryPath) => (
									<Badge
										key={repositoryPath}
										variant="secondary"
										title={repositoryPath}
										className="max-w-full gap-1 truncate text-xs font-normal"
									>
										<GitBranch className="size-3" />
										{repositoryLabel(repositoryPath)}
									</Badge>
								))}
							</div>
						)}
					</div>

					<div>
						<div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
							<span>
								<Trans>Sessions</Trans> ({dialogs.length})
							</span>
							<div className="flex min-w-0 items-center gap-3">
								{dialogs.length > PREVIEW_ROOTS && (
									<label className="flex h-7 w-36 min-w-0 items-center gap-1.5 rounded-md border px-2 focus-within:border-ring">
										<Search className="size-3.5 shrink-0" />
										<input
											type="search"
											placeholder={t({ message: "Search" })}
											aria-label={t({ message: "Sessions" })}
											className="w-full min-w-0 bg-transparent font-normal text-foreground outline-none"
											value={search}
											onChange={(event) => {
												setSearch(event.target.value);
												setShowAll(false);
											}}
										/>
									</label>
								)}
								{roots.length > PREVIEW_ROOTS && (
									<button
										type="button"
										onClick={() => setShowAll((value) => !value)}
										className="hover:text-foreground"
									>
										{showAll ? (
											<Trans>Show less</Trans>
										) : (
											<Trans>Show all</Trans>
										)}
									</button>
								)}
							</div>
						</div>
						{visibleRoots.length === 0 && query ? (
							<Trans>No results found.</Trans>
						) : visibleRoots.length === 0 ? (
							<div className="text-xs text-muted-foreground">
								<Trans>No sessions in this project yet</Trans>
							</div>
						) : (
							<ul className="flex flex-col divide-y divide-border/60">
								{visibleRoots.map((node) => {
									const total = countNodes(node);
									return (
										<li key={node.sessionId}>
											<button
												type="button"
												onClick={() => void openChatSession(node)}
												className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-fill-hover motion-reduce:transition-none"
											>
												<span
													title={node.title ?? undefined}
													className="min-w-0 flex-1 truncate"
												>
													{node.title ?? node.sessionId}
												</span>
												{total > 1 && (
													<span className="shrink-0 text-xs text-muted-foreground">
														+{total - 1}
													</span>
												)}
											</button>
										</li>
									);
								})}
							</ul>
						)}
					</div>
				</>
			)}
		</section>
	);
}
