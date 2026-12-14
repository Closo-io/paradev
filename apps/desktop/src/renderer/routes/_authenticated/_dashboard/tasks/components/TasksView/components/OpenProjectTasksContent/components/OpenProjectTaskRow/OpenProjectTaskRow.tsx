import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import { cn } from "@superset/ui/utils";
import { HiFlag, HiMiniPlay, HiOutlineUserCircle } from "react-icons/hi2";
import { LuArrowUpRight } from "react-icons/lu";
import { openProjectTaskToRunnable } from "../../../../../../utils/openProjectTaskToRunnable";
import type {
	OpenProjectStatus,
	OpenProjectTask,
	OpenProjectUser,
} from "../../../../../../utils/openProjectTypes";
import { OpenProjectAssigneeMenu } from "../../../../../OpenProjectAssigneeMenu";
import { OpenProjectPriorityMenu } from "../../../../../OpenProjectPriorityMenu";
import {
	OpenProjectStatusMenu,
	openProjectStatusColor,
} from "../../../../../OpenProjectStatusMenu";
import { RunInWorkspacePopover } from "../../../../../RunInWorkspacePopover";
import { isOpenProjectTaskOverdue } from "../../utils/openProjectFilters";

interface OpenProjectTaskRowProps {
	task: OpenProjectTask;
	statuses: OpenProjectStatus[];
	priorities: Array<{ id: number; name: string }>;
	users: OpenProjectUser[];
	isClosed: boolean;
	showProject: boolean;
	selected: boolean;
	onToggleSelect: (id: number, selected: boolean) => void;
	onOpen: (task: OpenProjectTask) => void;
	onStatusChange: (task: OpenProjectTask, statusId: number) => void;
	onPriorityChange: (task: OpenProjectTask, priorityId: number | null) => void;
	onAssigneeChange: (task: OpenProjectTask, assigneeId: number | null) => void;
}

export function OpenProjectTaskRow({
	task,
	statuses,
	priorities,
	users,
	isClosed,
	showProject,
	selected,
	onToggleSelect,
	onOpen,
	onStatusChange,
	onPriorityChange,
	onAssigneeChange,
}: OpenProjectTaskRowProps) {
	const { t } = useLingui();
	const { formatDate } = useFormat();
	const overdue = isOpenProjectTaskOverdue(task.dueDate, isClosed);

	return (
		// biome-ignore lint/a11y/useSemanticElements: row contains nested menus, checkboxes and buttons
		<div
			className={cn(
				"group flex h-10 cursor-pointer items-center gap-2.5 border-b border-border/50 px-4 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
				selected && "bg-accent/30",
			)}
			onClick={() => onOpen(task)}
			onKeyDown={(event) => {
				if (event.target !== event.currentTarget) return;
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					onOpen(task);
				}
			}}
			role="button"
			tabIndex={0}
		>
			<Checkbox
				checked={selected}
				onClick={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
				onCheckedChange={(checked) => onToggleSelect(task.id, checked === true)}
				aria-label={t({ message: `Select ${task.key}` })}
			/>
			<OpenProjectPriorityMenu
				currentPriorityId={task.priority?.id ?? null}
				priorities={priorities}
				onSelect={(priorityId) => onPriorityChange(task, priorityId)}
			>
				<button
					type="button"
					aria-label={t({ message: "Change priority" })}
					title={task.priority?.name ?? t({ message: "No priority" })}
					className="flex shrink-0 items-center"
					onClick={(event) => event.stopPropagation()}
				>
					<HiFlag
						className={cn(
							"size-3.5",
							task.priority ? "text-amber-500" : "text-muted-foreground/50",
						)}
					/>
				</button>
			</OpenProjectPriorityMenu>
			<span className="w-[72px] shrink-0 truncate font-mono text-xs text-muted-foreground tabular-nums">
				{task.key}
			</span>
			<OpenProjectStatusMenu
				currentStatusId={task.status.id}
				statuses={statuses}
				onSelect={(statusId) => onStatusChange(task, statusId)}
			>
				<button
					type="button"
					title={task.status.name}
					aria-label={t({ message: `Change status from ${task.status.name}` })}
					className="flex w-32 shrink-0 items-center gap-1.5 rounded-sm px-1 py-0.5 text-left text-xs text-muted-foreground hover:bg-accent"
					onClick={(event) => event.stopPropagation()}
				>
					<span
						className={cn(
							"size-2 shrink-0 rounded-full",
							openProjectStatusColor(isClosed),
						)}
					/>
					<span className="truncate">{task.status.name}</span>
				</button>
			</OpenProjectStatusMenu>
			<span className="min-w-0 flex-1 truncate text-sm font-medium">
				{task.subject}
			</span>
			{showProject && task.project.name && (
				<span className="hidden max-w-32 shrink-0 truncate text-xs text-muted-foreground @xl:inline">
					{task.project.name}
				</span>
			)}
			{task.dueDate && (
				<span
					className={cn(
						"hidden shrink-0 text-xs tabular-nums @lg:inline",
						overdue ? "font-medium text-destructive" : "text-muted-foreground",
					)}
				>
					{formatDate(new Date(`${task.dueDate}T00:00:00`), {
						month: "short",
						day: "numeric",
					})}
				</span>
			)}
			<div className="flex shrink-0 items-center gap-1">
				<OpenProjectAssigneeMenu
					assigneeId={task.assignee?.id ?? null}
					users={users}
					align="end"
					onSelect={(assigneeId) => onAssigneeChange(task, assigneeId)}
				>
					<button
						type="button"
						title={task.assignee?.name ?? t({ message: "No assignee" })}
						aria-label={task.assignee?.name ?? t({ message: "No assignee" })}
						className="flex shrink-0 items-center rounded-full"
						onClick={(event) => event.stopPropagation()}
					>
						{task.assignee ? (
							<Avatar
								size="xs"
								fullName={task.assignee.name}
								image={task.assignee.avatarUrl ?? undefined}
								className="rounded-full"
							/>
						) : (
							<HiOutlineUserCircle className="size-5 text-muted-foreground" />
						)}
					</button>
				</OpenProjectAssigneeMenu>
				<div className="hidden opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 @4xl:block">
					<RunInWorkspacePopover
						tasks={[openProjectTaskToRunnable(task)]}
						onComplete={() => {}}
						trigger={
							<Button
								variant="ghost"
								size="icon-xs"
								title={t({ message: "Start session" })}
								aria-label={t({ message: "Start session" })}
							>
								<HiMiniPlay className="size-3.5" />
							</Button>
						}
					/>
				</div>
				<Button
					variant="ghost"
					size="icon-xs"
					title={t({ message: "Open in OpenProject" })}
					aria-label={t({ message: "Open in OpenProject" })}
					asChild
				>
					<a
						href={task.url}
						target="_blank"
						rel="noopener noreferrer"
						onClick={(event) => event.stopPropagation()}
					>
						<LuArrowUpRight className="size-4" />
					</a>
				</Button>
			</div>
		</div>
	);
}
