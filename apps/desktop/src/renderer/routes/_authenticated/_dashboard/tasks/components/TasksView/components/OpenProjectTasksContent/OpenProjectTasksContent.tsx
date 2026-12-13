import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { slugifyOpenProjectBranch } from "@superset/shared/open-project";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { useDeferredValue, useState } from "react";
import { LuArrowUpRight, LuRefreshCw } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { RunInWorkspacePopover } from "../../../RunInWorkspacePopover";
import { TasksListSkeleton } from "../TasksListSkeleton";

interface OpenProjectTasksContentProps {
	search: string;
}

export function OpenProjectTasksContent({
	search,
}: OpenProjectTasksContentProps) {
	const { t } = useLingui();
	const deferredSearch = useDeferredValue(search);
	const [projectId, setProjectId] = useState<number | undefined>(undefined);
	const [includeClosed, setIncludeClosed] = useState(false);

	const config = cloudTrpc.openProject.getConfig.useQuery(undefined, {
		placeholderData: (previous) => previous,
	});
	const hasToken = Boolean(config.data?.config?.hasToken);
	const projects = cloudTrpc.openProject.listProjects.useQuery(undefined, {
		enabled: hasToken,
		placeholderData: (previous) => previous,
	});
	const tasks = cloudTrpc.openProject.listTasks.useQuery(
		{
			...(projectId ? { projectId } : {}),
			...(deferredSearch.trim() ? { query: deferredSearch.trim() } : {}),
			status: includeClosed ? undefined : "open",
			pageSize: 100,
		},
		{
			enabled: hasToken,
			placeholderData: (previous) => previous,
		},
	);

	if (config.isLoading || (hasToken && tasks.isLoading && !tasks.data)) {
		return (
			<div className="flex h-full min-h-0 flex-col overflow-hidden">
				<div className="flex h-10 shrink-0 items-center border-b bg-muted/30 px-4 text-xs text-muted-foreground">
					<Trans>Loading OpenProject…</Trans>
				</div>
				<TasksListSkeleton />
			</div>
		);
	}

	if (!config.data?.config?.hasToken) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
				<Trans>OpenProject is not connected for this organization.</Trans>
				<span>
					<Trans>
						An organization owner can add the host URL and API token in Settings
						→ Organization.
					</Trans>
				</span>
			</div>
		);
	}

	const baseUrl = config.data.config.baseUrl;
	const items = tasks.data?.items ?? [];

	return (
		<div className="flex h-full min-h-0 flex-col overflow-hidden">
			<div className="flex shrink-0 items-center gap-2 border-b bg-muted/30 px-4 py-2">
				<span className="text-xs text-muted-foreground" aria-live="polite">
					{items.length === 0 && tasks.isFetching ? (
						<Trans>Loading…</Trans>
					) : (
						<>
							<span className="tabular-nums">
								{items.length}
								{tasks.data?.hasMore ? "+" : ""}
							</span>{" "}
							<Plural
								value={items.length}
								one="OpenProject task"
								other="OpenProject tasks"
							/>
						</>
					)}
				</span>
				<Select
					value={projectId ? String(projectId) : "all"}
					onValueChange={(value) =>
						setProjectId(value === "all" ? undefined : Number(value))
					}
				>
					<SelectTrigger size="sm" className="h-7 w-52 text-xs">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							<Trans>All projects</Trans>
						</SelectItem>
						{(projects.data ?? []).map((project) => (
							<SelectItem key={project.id} value={String(project.id)}>
								{project.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Button
					variant="ghost"
					size="sm"
					className="h-7 text-xs"
					onClick={() => setIncludeClosed((prev) => !prev)}
				>
					{includeClosed ? (
						<Trans>Open only</Trans>
					) : (
						<Trans>Include closed</Trans>
					)}
				</Button>
				<Button
					variant="ghost"
					size="icon-xs"
					title={t({ message: "Refresh" })}
					aria-label={t({ message: "Refresh OpenProject tasks" })}
					disabled={tasks.isFetching}
					onClick={() => void tasks.refetch()}
				>
					<SpinningIcon
						icon={LuRefreshCw}
						className={
							tasks.isFetching
								? "size-3.5 animate-spin motion-reduce:animate-none"
								: "size-3.5"
						}
					/>
				</Button>
				<Button
					variant="outline"
					size="sm"
					className="h-7 gap-1 text-xs"
					asChild
				>
					<a href={baseUrl} target="_blank" rel="noopener noreferrer">
						<Trans>Open OpenProject</Trans>
						<LuArrowUpRight className="size-3.5" />
					</a>
				</Button>
			</div>

			{tasks.error && items.length === 0 ? (
				<div className="flex flex-col items-start gap-3 px-4 py-4 text-sm text-destructive">
					<span>{tasks.error.message}</span>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void tasks.refetch()}
					>
						<Trans>Try again</Trans>
					</Button>
				</div>
			) : items.length === 0 && tasks.isFetching ? (
				<TasksListSkeleton />
			) : items.length === 0 ? (
				<div className="flex flex-1 items-center justify-center p-8">
					<span className="text-sm text-muted-foreground">
						<Trans>No OpenProject tasks found.</Trans>
					</span>
				</div>
			) : (
				<div className="min-h-0 flex-1 overflow-y-auto">
					{items.map((task) => (
						<div
							key={task.id}
							className="flex min-h-10 items-center gap-3 border-b border-border/50 px-4 py-1.5 hover:bg-accent/50"
						>
							<span className="w-20 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
								{task.key}
							</span>
							<Badge variant="outline" className="shrink-0 text-[11px]">
								{task.status.name}
							</Badge>
							<div className="min-w-0 flex-1">
								<div className="truncate text-sm font-medium">
									{task.subject}
								</div>
								{task.project.name && (
									<div className="truncate text-[11px] text-muted-foreground">
										{task.project.name}
									</div>
								)}
							</div>
							<RunInWorkspacePopover
								tasks={[
									{
										id: null,
										slug: `op-${task.id}`,
										title: `${task.key}: ${task.subject}`,
										description: [task.description, task.url]
											.filter(Boolean)
											.join("\n\n"),
										branch: slugifyOpenProjectBranch(task.id, task.subject),
									},
								]}
								onComplete={() => {}}
								trigger={
									<Button variant="outline" size="sm" className="h-7 text-xs">
										<Trans>Start session</Trans>
									</Button>
								}
							/>
							<Button
								variant="ghost"
								size="icon-xs"
								title={t({ message: "Open in OpenProject" })}
								aria-label={t({ message: "Open in OpenProject" })}
								asChild
							>
								<a href={task.url} target="_blank" rel="noopener noreferrer">
									<LuArrowUpRight className="size-4" />
								</a>
							</Button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
