import { useDroppable } from "@dnd-kit/core";
import { cn } from "@superset/ui/utils";
import type { UIEvent } from "react";
import type {
	OpenProjectStatus,
	OpenProjectTask,
} from "../../../../../../../../utils/openProjectTypes";
import { openProjectStatusColor } from "../../../../../../../OpenProjectStatusMenu";
import { OpenProjectBoardCard } from "../OpenProjectBoardCard";

interface OpenProjectBoardColumnProps {
	status: OpenProjectStatus;
	tasks: OpenProjectTask[];
	selectedIds: ReadonlySet<number>;
	onToggleSelect: (id: number, selected: boolean) => void;
	onOpen: (task: OpenProjectTask) => void;
	onScroll: (event: UIEvent<HTMLDivElement>) => void;
}

export function OpenProjectBoardColumn({
	status,
	tasks,
	selectedIds,
	onToggleSelect,
	onOpen,
	onScroll,
}: OpenProjectBoardColumnProps) {
	const { setNodeRef, isOver } = useDroppable({
		id: `op-column-${status.id}`,
		data: { status },
	});

	return (
		<div className="flex w-[280px] min-w-[280px] shrink-0 flex-col">
			<div className="mb-1 flex items-center gap-2 px-2 py-1.5">
				<span
					className={cn(
						"size-2 shrink-0 rounded-full",
						openProjectStatusColor(status.isClosed),
					)}
				/>
				<span className="truncate text-sm font-medium">{status.name}</span>
				<span className="text-xs text-muted-foreground tabular-nums">
					{tasks.length}
				</span>
			</div>
			<div
				ref={setNodeRef}
				onScroll={onScroll}
				className={cn(
					"flex min-h-[80px] flex-1 flex-col gap-1.5 overflow-y-auto rounded-md p-0.5 transition-colors",
					isOver && "bg-accent/20",
				)}
			>
				{tasks.map((task) => (
					<OpenProjectBoardCard
						key={task.id}
						task={task}
						isClosed={status.isClosed}
						selected={selectedIds.has(task.id)}
						onToggleSelect={onToggleSelect}
						onOpen={onOpen}
					/>
				))}
			</div>
		</div>
	);
}
