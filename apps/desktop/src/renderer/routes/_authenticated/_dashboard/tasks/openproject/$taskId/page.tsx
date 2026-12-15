import { Trans, useLingui } from "@lingui/react/macro";
import { isClosoTracker } from "@superset/shared/open-project";
import { Button } from "@superset/ui/button";
import { ScrollArea } from "@superset/ui/scroll-area";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { HiMiniPlay, HiOutlinePencilSquare } from "react-icons/hi2";
import { MarkdownEditor } from "renderer/components/MarkdownEditor";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { resolveProjectFilterParams } from "renderer/routes/_authenticated/_dashboard/components/ProjectFilter/project-filter-utils";
import { WorkItemDetailHeader } from "renderer/routes/_authenticated/_dashboard/components/WorkItemDetailHeader";
import { WorkItemDetailState } from "renderer/routes/_authenticated/_dashboard/components/WorkItemDetailState";
import { AtlasRequirement } from "../../components/AtlasRequirement";
import { OpenProjectStatusMenu } from "../../components/OpenProjectStatusMenu";
import { OpenProjectTaskPageButton } from "../../components/OpenProjectTaskPageButton";
import { RunInWorkspacePopover } from "../../components/RunInWorkspacePopover";
import { useOpenProjectMeta } from "../../hooks/useOpenProjectMeta";
import { useOpenProjectTaskActions } from "../../hooks/useOpenProjectTaskActions";
import { Route as TasksLayoutRoute } from "../../layout";
import { tasksSearchFromFilters } from "../../stores/tasks-filter-state";
import { openProjectTaskToRunnable } from "../../utils/openProjectTaskToRunnable";
import { OpenProjectTaskActivities } from "./components/OpenProjectTaskActivities";
import { OpenProjectTaskAttachments } from "./components/OpenProjectTaskAttachments";
import { OpenProjectTaskSidebar } from "./components/OpenProjectTaskSidebar";

export const Route = createFileRoute(
	"/_authenticated/_dashboard/tasks/openproject/$taskId/",
)({
	component: OpenProjectTaskDetailPage,
});

function OpenProjectTaskDetailPage() {
	const { t } = useLingui();
	const { taskId } = Route.useParams();
	const search = TasksLayoutRoute.useSearch();
	const navigate = useNavigate();
	const numericId = Number(taskId);
	const isValidId = Number.isInteger(numericId) && numericId > 0;

	const backSearch = useMemo(
		() =>
			tasksSearchFromFilters({
				tab: search.tab ?? "all",
				assignee: search.assignee ?? null,
				label: null,
				search: search.search ?? "",
				typeTab: "tasks",
				projectFilters: resolveProjectFilterParams(search.projects, null, []),
				includeClosedIssues: search.state === "all",
			}),
		[search.assignee, search.projects, search.search, search.state, search.tab],
	);

	const {
		data: task,
		isLoading,
		error,
		refetch,
	} = cloudTrpc.openProject.getTask.useQuery(
		{ id: numericId },
		{ enabled: isValidId, staleTime: 15_000, retry: false },
	);
	const { statuses } = useOpenProjectMeta(Boolean(task));
	const { updateTask } = useOpenProjectTaskActions();

	const [subjectDraft, setSubjectDraft] = useState<string | null>(null);
	const [isEditingDescription, setIsEditingDescription] = useState(false);
	const [descriptionDraft, setDescriptionDraft] = useState("");
	const [previousTaskId, setPreviousTaskId] = useState(taskId);
	if (previousTaskId !== taskId) {
		setPreviousTaskId(taskId);
		setSubjectDraft(null);
		setIsEditingDescription(false);
	}

	const header = (
		<WorkItemDetailHeader
			itemLabel={task?.key ?? (isValidId ? `OP-${numericId}` : taskId)}
			icon={
				task ? (
					<span
						className={
							task.status.isClosed
								? "size-2 rounded-full bg-emerald-500"
								: "size-2 rounded-full bg-blue-500"
						}
					/>
				) : null
			}
			backLabel={t({ message: "Back to OpenProject" })}
			externalLabel={t({ message: "Open in OpenProject" })}
			url={task?.url ?? null}
			onBack={() =>
				navigate({
					to: "/tasks",
					search: {
						...backSearch,
						opProject: search.opProject,
						opStatus: search.opStatus,
						opAssignee: search.opAssignee,
					},
				})
			}
			onAddToWorkspace={null}
			actions={
				task ? (
					<>
						<RunInWorkspacePopover
							tasks={[openProjectTaskToRunnable(task)]}
							onComplete={() => {}}
							trigger={
								<Button variant="outline" size="sm" className="h-8 gap-1.5">
									<HiMiniPlay className="size-3.5" />
									<span className="hidden @md:inline">
										<Trans>Start session</Trans>
									</span>
								</Button>
							}
						/>
						<OpenProjectTaskPageButton task={task} size="sm" />
					</>
				) : null
			}
		/>
	);

	if (!isValidId || isLoading || !task) {
		return (
			<div className="flex min-h-0 flex-1 flex-col">
				{header}
				<WorkItemDetailState
					message={
						!isValidId
							? t({ message: "Invalid OpenProject task ID." })
							: isLoading
								? t({ message: "Loading OpenProject task…" })
								: (error?.message ??
									t({ message: "OpenProject task not found." }))
					}
					isLoading={isValidId && isLoading}
					isError={!isValidId || !isLoading}
					onRetry={isValidId && !isLoading ? () => void refetch() : undefined}
				/>
			</div>
		);
	}

	const saveSubject = () => {
		if (subjectDraft === null) return;
		const next = subjectDraft.trim();
		setSubjectDraft(null);
		if (next && next !== task.subject) {
			void updateTask(task, { subject: next });
		}
	};

	return (
		<div className="@container flex min-h-0 flex-1 flex-col overflow-auto">
			<div className="flex min-h-0 flex-1 flex-col overflow-auto @3xl:flex-row @3xl:overflow-hidden">
				<div className="flex min-w-0 shrink-0 flex-col @3xl:min-h-0 @3xl:flex-1">
					{header}
					{error && (
						<div
							className="flex items-center gap-3 px-5 py-2 text-xs text-destructive"
							role="alert"
						>
							{error.message}{" "}
							<Button
								variant="outline"
								size="sm"
								onClick={() => void refetch()}
							>
								<Trans>Try again</Trans>
							</Button>
						</div>
					)}
					<ScrollArea className="@3xl:min-h-0 @3xl:flex-1">
						<div className="max-w-4xl space-y-8 px-4 py-5 @md:px-6 @md:py-6">
							<div className="space-y-3">
								<textarea
									rows={1}
									value={subjectDraft ?? task.subject}
									onChange={(event) => setSubjectDraft(event.target.value)}
									onBlur={saveSubject}
									onKeyDown={(event) => {
										if (
											event.key === "Enter" &&
											!event.nativeEvent.isComposing
										) {
											event.preventDefault();
											event.currentTarget.blur();
										}
										if (event.key === "Escape") setSubjectDraft(null);
									}}
									aria-label={t({ message: "Task subject" })}
									className="w-full resize-none break-words border-b border-transparent bg-transparent text-lg font-semibold leading-6 [field-sizing:content] outline-none transition-colors hover:border-border/60 focus:border-primary"
								/>
								<div className="flex items-center gap-2">
									<OpenProjectStatusMenu
										currentStatusId={task.status.id}
										statuses={statuses}
										onSelect={(statusId) => void updateTask(task, { statusId })}
									>
										<Button
											variant="outline"
											size="sm"
											className="h-7 gap-2 text-xs font-normal"
										>
											<span
												className={
													task.status.isClosed
														? "size-2 rounded-full bg-emerald-500"
														: "size-2 rounded-full bg-blue-500"
												}
											/>
											{task.status.name}
										</Button>
									</OpenProjectStatusMenu>
									{task.priority && (
										<span className="rounded-md border border-border/60 px-2 py-1 text-xs text-muted-foreground">
											{task.priority.name}
										</span>
									)}
									{task.type && (
										<span className="rounded-md border border-border/60 px-2 py-1 text-xs text-muted-foreground">
											{task.type.name}
										</span>
									)}
								</div>
							</div>

							{!isEditingDescription && isClosoTracker(task.url) && (
								<AtlasRequirement key={task.id} task={task} />
							)}
							<section className="space-y-2">
								<div className="flex items-center justify-between">
									<h2 className="text-sm font-medium text-muted-foreground">
										<Trans>Description</Trans>
									</h2>
									{!isEditingDescription ? (
										<Button
											variant="ghost"
											size="xs"
											className="gap-1.5 text-xs"
											onClick={() => {
												setDescriptionDraft(task.description);
												setIsEditingDescription(true);
											}}
										>
											<HiOutlinePencilSquare className="size-3.5" />
											<Trans>Edit</Trans>
										</Button>
									) : (
										<div className="flex items-center gap-2">
											<Button
												variant="ghost"
												size="xs"
												onClick={() => setIsEditingDescription(false)}
											>
												<Trans>Cancel</Trans>
											</Button>
											<Button
												size="xs"
												onClick={() => {
													if (descriptionDraft !== task.description) {
														void updateTask(task, {
															description: descriptionDraft,
														});
													}
													setIsEditingDescription(false);
												}}
											>
												<Trans>Save</Trans>
											</Button>
										</div>
									)}
								</div>
								{isEditingDescription ? (
									<div className="rounded-md border border-border p-3">
										<MarkdownEditor
											content={descriptionDraft}
											editable
											autoFocus
											onChange={setDescriptionDraft}
											placeholder={t({ message: "Add description..." })}
											editorClassName="min-h-[180px] text-sm leading-relaxed"
										/>
									</div>
								) : task.description.trim() ? (
									<MarkdownEditor content={task.description} editable={false} />
								) : (
									<p className="text-sm italic text-muted-foreground">
										<Trans>No description provided.</Trans>
									</p>
								)}
							</section>

							<div className="border-t border-border/60" />
							<OpenProjectTaskActivities taskId={task.id} />
							<div className="border-t border-border/60" />
							<OpenProjectTaskAttachments task={task} />
						</div>
					</ScrollArea>
				</div>
				<OpenProjectTaskSidebar key={task.id} task={task} />
			</div>
		</div>
	);
}
