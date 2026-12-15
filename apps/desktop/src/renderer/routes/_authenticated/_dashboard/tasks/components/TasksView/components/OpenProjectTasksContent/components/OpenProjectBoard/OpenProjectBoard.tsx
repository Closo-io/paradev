import {
	DndContext,
	type DragEndEvent,
	DragOverlay,
	type DragStartEvent,
	MouseSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { type UIEvent, useCallback, useMemo, useState } from "react";
import type {
	OpenProjectStatus,
	OpenProjectTask,
} from "../../../../../../utils/openProjectTypes";
import { OpenProjectBoardCard } from "./components/OpenProjectBoardCard";
import { OpenProjectBoardColumn } from "./components/OpenProjectBoardColumn";

const LOAD_MORE_DISTANCE = 400;

interface OpenProjectBoardProps {
	tasks: OpenProjectTask[];
	statuses: OpenProjectStatus[];
	selectedIds: ReadonlySet<number>;
	onToggleSelect: (id: number, selected: boolean) => void;
	onOpen: (task: OpenProjectTask) => void;
	onMoveTask: (task: OpenProjectTask, statusId: number) => void;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	onLoadMore: () => void;
}

export function OpenProjectBoard({
	tasks,
	statuses,
	selectedIds,
	onToggleSelect,
	onOpen,
	onMoveTask,
	hasNextPage,
	isFetchingNextPage,
	onLoadMore,
}: OpenProjectBoardProps) {
	const [activeTask, setActiveTask] = useState<OpenProjectTask | null>(null);
	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
		useSensor(TouchSensor, {
			activationConstraint: { delay: 200, tolerance: 5 },
		}),
	);

	const tasksByStatus = useMemo(() => {
		const map = new Map<number, OpenProjectTask[]>();
		for (const task of tasks) {
			const group = map.get(task.status.id);
			if (group) group.push(task);
			else map.set(task.status.id, [task]);
		}
		return map;
	}, [tasks]);

	const columns = useMemo(() => {
		const byId = new Map<number, OpenProjectStatus>();
		for (const status of statuses) byId.set(status.id, status);
		for (const task of tasks) {
			if (task.status.id > 0 && !byId.has(task.status.id)) {
				byId.set(task.status.id, {
					id: task.status.id,
					name: task.status.name,
					isClosed: task.status.isClosed,
				});
			}
		}
		return [...byId.values()].sort(
			(a, b) =>
				Number(tasksByStatus.has(b.id)) - Number(tasksByStatus.has(a.id)) ||
				Number(a.isClosed) - Number(b.isClosed),
		);
	}, [statuses, tasks, tasksByStatus]);

	const handleDragStart = (event: DragStartEvent) => {
		setActiveTask(tasks.find((task) => task.id === event.active.id) ?? null);
	};

	const handleDragEnd = (event: DragEndEvent) => {
		setActiveTask(null);
		const status = event.over?.data.current?.status as
			| OpenProjectStatus
			| undefined;
		const task = tasks.find((candidate) => candidate.id === event.active.id);
		if (!status || !task || task.status.id === status.id) return;
		onMoveTask(task, status.id);
	};

	const handleColumnScroll = useCallback(
		(event: UIEvent<HTMLDivElement>) => {
			if (!hasNextPage || isFetchingNextPage) return;
			const { scrollTop, clientHeight, scrollHeight } = event.currentTarget;
			if (scrollHeight - scrollTop - clientHeight > LOAD_MORE_DISTANCE) return;
			onLoadMore();
		},
		[hasNextPage, isFetchingNextPage, onLoadMore],
	);

	return (
		<DndContext
			sensors={sensors}
			onDragStart={handleDragStart}
			onDragEnd={handleDragEnd}
			onDragCancel={() => setActiveTask(null)}
		>
			<div className="flex min-h-0 min-w-0 flex-1 gap-2 overflow-x-auto overflow-y-hidden px-4 py-3">
				{columns.map((status) => (
					<OpenProjectBoardColumn
						key={status.id}
						status={status}
						tasks={tasksByStatus.get(status.id) ?? []}
						selectedIds={selectedIds}
						onToggleSelect={onToggleSelect}
						onOpen={onOpen}
						onScroll={handleColumnScroll}
					/>
				))}
			</div>
			<DragOverlay dropAnimation={null}>
				{activeTask && (
					<div className="w-[268px]">
						<OpenProjectBoardCard
							task={activeTask}
							isClosed={activeTask.status.isClosed}
							selected={selectedIds.has(activeTask.id)}
							onToggleSelect={() => {}}
							onOpen={() => {}}
							overlay
						/>
					</div>
				)}
			</DragOverlay>
		</DndContext>
	);
}
