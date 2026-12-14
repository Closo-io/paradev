import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Checkbox } from "@superset/ui/checkbox";
import { cn } from "@superset/ui/utils";
import { HiFlag, HiOutlineUserCircle } from "react-icons/hi2";
import type { OpenProjectTask } from "../../../../../../../../utils/openProjectTypes";
import { isOpenProjectTaskOverdue } from "../../../../utils/openProjectFilters";

interface OpenProjectBoardCardProps {
	task: OpenProjectTask;
	isClosed: boolean;
	selected: boolean;
	onToggleSelect: (id: number, selected: boolean) => void;
	onOpen: (task: OpenProjectTask) => void;
	overlay?: boolean;
}

export function OpenProjectBoardCard({
	task,
	isClosed,
	selected,
	onToggleSelect,
	onOpen,
	overlay,
}: OpenProjectBoardCardProps) {
	const { t } = useLingui();
	const { formatDate } = useFormat();
	const { attributes, listeners, setNodeRef, transform, isDragging } =
		useDraggable({ id: task.id, disabled: overlay });
	const overdue = isOpenProjectTaskOverdue(task.dueDate, isClosed);

	return (
		// biome-ignore lint/a11y/useSemanticElements: draggable card needs a div for dnd-kit attributes
		<div
			ref={setNodeRef}
			style={{ transform: CSS.Translate.toString(transform) }}
			{...attributes}
			{...listeners}
			role="button"
			tabIndex={0}
			className={cn(
				"group cursor-grab rounded-md border border-border/60 bg-card px-3 py-2.5 transition-colors hover:bg-accent/30 active:cursor-grabbing",
				isDragging && "opacity-40",
				selected && "border-primary/60 bg-accent/20",
				overlay && "cursor-grabbing border-border shadow-xl",
			)}
			onClick={() => onOpen(task)}
			onKeyDown={(event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					onOpen(task);
				}
			}}
		>
			<div className="mb-1.5 flex items-center gap-2">
				<Checkbox
					checked={selected}
					onClick={(event) => event.stopPropagation()}
					onKeyDown={(event) => event.stopPropagation()}
					onCheckedChange={(checked) =>
						onToggleSelect(task.id, checked === true)
					}
					aria-label={t({ message: `Select ${task.key}` })}
				/>
				<span className="flex-1 truncate font-mono text-xs text-muted-foreground tabular-nums">
					{task.key}
				</span>
				{task.assignee ? (
					<Avatar
						size="xs"
						fullName={task.assignee.name}
						image={task.assignee.avatarUrl ?? undefined}
						className="rounded-full"
					/>
				) : (
					<HiOutlineUserCircle className="size-4 text-muted-foreground/50" />
				)}
			</div>
			<p className="mb-2 line-clamp-2 text-sm leading-snug">{task.subject}</p>
			<div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
				{task.project.name && (
					<span className="max-w-full truncate rounded-full border border-border/70 px-1.5 py-0.5">
						{task.project.name}
					</span>
				)}
				{task.priority && (
					<span className="inline-flex items-center gap-1">
						<HiFlag className="size-3 text-amber-500" />
						{task.priority.name}
					</span>
				)}
				{task.dueDate && (
					<span
						className={cn(
							"tabular-nums",
							overdue && "font-medium text-destructive",
						)}
					>
						{formatDate(new Date(`${task.dueDate}T00:00:00`), {
							month: "short",
							day: "numeric",
						})}
					</span>
				)}
			</div>
		</div>
	);
}
