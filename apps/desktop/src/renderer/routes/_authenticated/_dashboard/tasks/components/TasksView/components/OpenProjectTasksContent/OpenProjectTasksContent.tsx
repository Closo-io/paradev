import { plural } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuArrowUpRight, LuRefreshCw } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useOpenProjectMeta } from "../../../../hooks/useOpenProjectMeta";
import { useOpenProjectTaskActions } from "../../../../hooks/useOpenProjectTaskActions";
import type { ViewMode } from "../../../../stores/tasks-filter-state";
import type {
	OpenProjectTask,
	UpdateWorkPackagePatch,
} from "../../../../utils/openProjectTypes";
import { TasksListSkeleton } from "../TasksListSkeleton";
import { OpenProjectBoard } from "./components/OpenProjectBoard";
import { OpenProjectBulkBar } from "./components/OpenProjectBulkBar";
import { OpenProjectTaskRow } from "./components/OpenProjectTaskRow";
import { useOpenProjectTasks } from "./hooks/useOpenProjectTasks";
import {
	assigneeFilterToQuery,
	type OpenProjectAssigneeFilter,
	type OpenProjectStatusFilter,
	statusFilterToQuery,
} from "./utils/openProjectFilters";

interface OpenProjectTasksContentProps {
	search: string;
	viewMode?: ViewMode;
}

export function OpenProjectTasksContent({
	search,
	viewMode = "table",
}: OpenProjectTasksContentProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const utils = cloudTrpc.useUtils();
	const [projectId, setProjectId] = useState<number | undefined>(undefined);
	const [statusFilter, setStatusFilter] =
		useState<OpenProjectStatusFilter>("open");
	const [assigneeFilter, setAssigneeFilter] =
		useState<OpenProjectAssigneeFilter>("all");
	const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(
		() => new Set(),
	);
	const sentinelRef = useRef<HTMLDivElement | null>(null);

	const config = cloudTrpc.openProject.getConfig.useQuery(undefined, {
		placeholderData: (previous) => previous,
	});
	const hasToken = Boolean(config.data?.config?.hasToken);
	const projects = cloudTrpc.openProject.listProjects.useQuery(undefined, {
		enabled: hasToken,
		placeholderData: (previous) => previous,
	});
	const { statuses, priorities, users } = useOpenProjectMeta(hasToken);

	const tasksQuery = useOpenProjectTasks({
		projectId,
		search,
		status: statusFilterToQuery(statusFilter),
		assignee: assigneeFilterToQuery(assigneeFilter),
		enabled: hasToken,
	});
	const {
		tasks,
		total,
		error,
		isLoading,
		isFetching,
		hasNextPage,
		isFetchingNextPage,
		fetchNextPage,
		refetch,
	} = tasksQuery;

	const { updateTask, addComment, isCommenting } = useOpenProjectTaskActions();

	const bulkMutation = cloudTrpc.openProject.bulkUpdateTasks.useMutation({
		onSuccess: (result) => {
			if (result.failed.length === 0) {
				toast.success(
					t({
						message: plural(result.succeeded.length, {
							one: "Updated # task",
							other: "Updated # tasks",
						}),
					}),
				);
			} else {
				toast.warning(
					t({
						message: `Updated ${result.succeeded.length} of ${result.succeeded.length + result.failed.length} tasks. First error: ${result.failed[0]?.message ?? "Unknown error"}`,
					}),
				);
			}
			setSelectedIds(new Set());
			void utils.openProject.listTasks.invalidate();
		},
		onError: (err) =>
			toast.error(errorMessage(err, t({ message: "Bulk update failed" }))),
	});

	const filtersKey = `${projectId}:${statusFilter}:${assigneeFilter}:${search}:${viewMode}`;
	const [previousFiltersKey, setPreviousFiltersKey] = useState(filtersKey);
	if (previousFiltersKey !== filtersKey) {
		setPreviousFiltersKey(filtersKey);
		setSelectedIds(new Set());
	}

	const statusClosedById = useMemo(() => {
		const map = new Map<number, boolean>();
		for (const status of statuses) map.set(status.id, status.isClosed);
		return map;
	}, [statuses]);

	const isTaskClosed = useCallback(
		(task: OpenProjectTask) =>
			statusClosedById.get(task.status.id) ?? task.status.isClosed,
		[statusClosedById],
	);

	const selectedTasks = useMemo(
		() => tasks.filter((task) => selectedIds.has(task.id)),
		[tasks, selectedIds],
	);

	const handleToggleSelect = useCallback((id: number, selected: boolean) => {
		setSelectedIds((previous) => {
			const next = new Set(previous);
			if (selected) next.add(id);
			else next.delete(id);
			return next;
		});
	}, []);

	const handleOpen = useCallback(
		(task: OpenProjectTask) => {
			navigate({
				to: "/tasks/openproject/$taskId",
				params: { taskId: String(task.id) },
			});
		},
		[navigate],
	);

	const handleStatusChange = useCallback(
		(task: OpenProjectTask, statusId: number) => {
			void updateTask(task, { statusId });
		},
		[updateTask],
	);

	const handleMoveTask = useCallback(
		async (task: OpenProjectTask, statusId: number) => {
			const status = statuses.find((candidate) => candidate.id === statusId);
			if (!status) return;
			await utils.openProject.listTasks.cancel();
			const previous = utils.openProject.listTasks.getInfiniteData();
			const patchStatus = (item: OpenProjectTask) =>
				item.id === task.id
					? {
							...item,
							status: {
								id: status.id,
								name: status.name,
								isClosed: status.isClosed,
							},
						}
					: item;
			utils.openProject.listTasks.setInfiniteData(undefined, (old) =>
				old
					? {
							...old,
							pages: old.pages.map((page) => ({
								...page,
								items: page.items.map(patchStatus),
							})),
						}
					: old,
			);
			try {
				await updateTask(task, { statusId });
			} catch {
				utils.openProject.listTasks.setInfiniteData(undefined, previous);
				void utils.openProject.listTasks.invalidate();
			}
		},
		[statuses, updateTask, utils],
	);

	const handleBulkComment = useCallback(
		async (raw: string) => {
			const results = await Promise.allSettled(
				selectedTasks.map((task) => addComment(task.id, raw)),
			);
			const ok = results.filter(
				(result) => result.status === "fulfilled",
			).length;
			toast.success(
				t({
					message: `Added comment to ${ok} of ${selectedTasks.length} tasks`,
				}),
			);
			setSelectedIds(new Set());
		},
		[addComment, selectedTasks, t],
	);

	useEffect(() => {
		const sentinel = sentinelRef.current;
		if (!sentinel || !hasNextPage) return;
		const observer = new IntersectionObserver((entries) => {
			if (
				entries.some((entry) => entry.isIntersecting) &&
				!isFetchingNextPage
			) {
				void fetchNextPage();
			}
		});
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [hasNextPage, isFetchingNextPage, fetchNextPage]);

	if (config.isLoading || (hasToken && isLoading && tasks.length === 0)) {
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
	const showProject = projectId === undefined;

	return (
		<div
			className="@container flex h-full min-h-0 flex-col overflow-hidden"
			aria-busy={isFetching}
		>
			<div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/30 px-4 py-2">
				<span className="text-xs text-muted-foreground" aria-live="polite">
					{tasks.length === 0 && isFetching ? (
						<Trans>Loading…</Trans>
					) : (
						<>
							<span className="tabular-nums">
								{tasks.length}
								{hasNextPage ? "+" : ""}
							</span>{" "}
							<Plural
								value={tasks.length}
								one="OpenProject task"
								other="OpenProject tasks"
							/>
							{total > tasks.length && (
								<span className="tabular-nums"> / {total}</span>
							)}
						</>
					)}
				</span>
				<Select
					value={projectId ? String(projectId) : "all"}
					onValueChange={(value) =>
						setProjectId(value === "all" ? undefined : Number(value))
					}
				>
					<SelectTrigger size="sm" className="h-7 w-44 text-xs">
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
				<Select
					value={statusFilter}
					onValueChange={(value) =>
						setStatusFilter(value as OpenProjectStatusFilter)
					}
				>
					<SelectTrigger size="sm" className="h-7 w-40 text-xs">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							<Trans>All statuses</Trans>
						</SelectItem>
						<SelectItem value="open">
							<Trans>Open</Trans>
						</SelectItem>
						<SelectItem value="closed">
							<Trans>Closed</Trans>
						</SelectItem>
						{statuses.map((status) => (
							<SelectItem key={status.id} value={`status:${status.id}`}>
								{status.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Select
					value={assigneeFilter}
					onValueChange={(value) =>
						setAssigneeFilter(value as OpenProjectAssigneeFilter)
					}
				>
					<SelectTrigger size="sm" className="h-7 w-40 text-xs">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							<Trans>All assignees</Trans>
						</SelectItem>
						<SelectItem value="me">
							<Trans>Assigned to me</Trans>
						</SelectItem>
						<SelectItem value="unassigned">
							<Trans>Unassigned</Trans>
						</SelectItem>
						{users.map((user) => (
							<SelectItem key={user.id} value={`user:${user.id}`}>
								{user.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<div className="ml-auto flex items-center gap-1">
					<Button
						variant="ghost"
						size="icon-xs"
						title={t({ message: "Refresh" })}
						aria-label={t({ message: "Refresh OpenProject tasks" })}
						disabled={isFetching}
						onClick={() => void refetch()}
					>
						<SpinningIcon
							icon={LuRefreshCw}
							className={
								isFetching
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
			</div>

			{selectedTasks.length > 0 && (
				<OpenProjectBulkBar
					tasks={selectedTasks}
					statuses={statuses}
					priorities={priorities}
					users={users}
					isUpdating={bulkMutation.isPending}
					isCommenting={isCommenting}
					onClear={() => setSelectedIds(new Set())}
					onBulkPatch={(patch) => {
						const cleanPatch: UpdateWorkPackagePatch = {};
						if (patch.statusId !== undefined)
							cleanPatch.statusId = patch.statusId;
						if (patch.priorityId !== undefined)
							cleanPatch.priorityId = patch.priorityId;
						if (patch.assigneeId !== undefined)
							cleanPatch.assigneeId = patch.assigneeId;
						if (patch.dueDate !== undefined) cleanPatch.dueDate = patch.dueDate;
						bulkMutation.mutate({
							ids: selectedTasks.map((task) => task.id),
							patch: cleanPatch,
						});
					}}
					onBulkComment={handleBulkComment}
				/>
			)}

			{error && tasks.length === 0 ? (
				<div className="flex flex-col items-start gap-3 px-4 py-4 text-sm text-destructive">
					<span>{error.message}</span>
					<Button variant="outline" size="sm" onClick={() => void refetch()}>
						<Trans>Try again</Trans>
					</Button>
				</div>
			) : tasks.length === 0 && isFetching ? (
				<TasksListSkeleton />
			) : tasks.length === 0 ? (
				<div className="flex flex-1 items-center justify-center p-8">
					<span className="text-sm text-muted-foreground">
						<Trans>No OpenProject tasks found.</Trans>
					</span>
				</div>
			) : viewMode === "board" ? (
				<OpenProjectBoard
					tasks={tasks}
					statuses={statuses}
					selectedIds={selectedIds}
					onToggleSelect={handleToggleSelect}
					onOpen={handleOpen}
					onMoveTask={(task, statusId) => void handleMoveTask(task, statusId)}
					hasNextPage={Boolean(hasNextPage)}
					isFetchingNextPage={isFetchingNextPage}
					onLoadMore={() => void fetchNextPage()}
				/>
			) : (
				<div className="min-h-0 flex-1 overflow-y-auto">
					{tasks.map((task) => (
						<OpenProjectTaskRow
							key={task.id}
							task={task}
							statuses={statuses}
							priorities={priorities}
							users={users}
							isClosed={isTaskClosed(task)}
							showProject={showProject}
							selected={selectedIds.has(task.id)}
							onToggleSelect={handleToggleSelect}
							onOpen={handleOpen}
							onStatusChange={handleStatusChange}
							onPriorityChange={(item, priorityId) =>
								void updateTask(item, { priorityId })
							}
							onAssigneeChange={(item, assigneeId) =>
								void updateTask(item, { assigneeId })
							}
						/>
					))}
					<div
						ref={sentinelRef}
						className="flex items-center justify-center py-3"
					>
						{isFetchingNextPage ? (
							<SpinningIcon
								icon={LuRefreshCw}
								className="size-4 animate-spin motion-reduce:animate-none"
							/>
						) : hasNextPage ? (
							<Button
								variant="ghost"
								size="sm"
								className="text-xs text-muted-foreground"
								onClick={() => void fetchNextPage()}
							>
								<Trans>Load more</Trans>
							</Button>
						) : null}
					</div>
				</div>
			)}
		</div>
	);
}
