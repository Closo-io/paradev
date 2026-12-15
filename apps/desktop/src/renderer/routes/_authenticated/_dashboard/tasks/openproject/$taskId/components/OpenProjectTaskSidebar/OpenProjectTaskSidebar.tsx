import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { HiFlag, HiOutlineUserCircle } from "react-icons/hi2";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { OpenProjectAssigneeMenu } from "../../../../components/OpenProjectAssigneeMenu";
import {
	OpenProjectStatusMenu,
	openProjectStatusColor,
} from "../../../../components/OpenProjectStatusMenu";
import { useOpenProjectMeta } from "../../../../hooks/useOpenProjectMeta";
import { useOpenProjectTaskActions } from "../../../../hooks/useOpenProjectTaskActions";
import type { OpenProjectTask } from "../../../../utils/openProjectTypes";

interface OpenProjectTaskSidebarProps {
	task: OpenProjectTask;
}

function SidebarRow({
	label,
	children,
}: {
	label: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<div className="flex items-start gap-3 py-1.5">
			<div className="w-28 shrink-0 pt-1 text-xs text-muted-foreground">
				{label}
			</div>
			<div className="min-w-0 flex-1">{children}</div>
		</div>
	);
}

export function OpenProjectTaskSidebar({ task }: OpenProjectTaskSidebarProps) {
	const { t } = useLingui();
	const { formatDate, formatDateTime } = useFormat();
	const { statuses, priorities, types, users } = useOpenProjectMeta(true);
	const { updateTask, isUpdating } = useOpenProjectTaskActions();
	const [percentageInput, setPercentageInput] = useState<string | null>(null);

	const projectTypes = cloudTrpc.openProject.listProjectTypes.useQuery(
		{ projectId: task.project.id },
		{ enabled: task.project.id > 0, staleTime: 5 * 60_000, retry: false },
	);
	const versions = cloudTrpc.openProject.listProjectVersions.useQuery(
		{ projectId: task.project.id },
		{ enabled: task.project.id > 0, staleTime: 5 * 60_000, retry: false },
	);

	const availableTypes =
		projectTypes.data && projectTypes.data.length > 0
			? projectTypes.data
			: types;

	const patch = (changes: Parameters<typeof updateTask>[1]) => {
		void updateTask(task, changes);
	};

	return (
		<aside className="flex w-full shrink-0 flex-col border-t border-border/60 px-4 py-4 @3xl:w-80 @3xl:overflow-y-auto @3xl:border-t-0 @3xl:border-l">
			<div className="mb-2 flex items-center justify-between">
				<span className="text-xs font-medium text-muted-foreground">
					<Trans>Properties</Trans>
				</span>
				{isUpdating && (
					<span className="text-xs text-muted-foreground">
						<Trans>Saving…</Trans>
					</span>
				)}
			</div>

			<SidebarRow label={<Trans>Status</Trans>}>
				<OpenProjectStatusMenu
					currentStatusId={task.status.id}
					statuses={statuses}
					onSelect={(statusId) => patch({ statusId })}
				>
					<Button
						variant="ghost"
						size="sm"
						className="h-7 w-full justify-start gap-2 px-2 text-xs font-normal"
					>
						<span
							className={cn(
								"size-2 shrink-0 rounded-full",
								openProjectStatusColor(task.status.isClosed),
							)}
						/>
						<span className="truncate">{task.status.name}</span>
					</Button>
				</OpenProjectStatusMenu>
			</SidebarRow>

			<SidebarRow label={<Trans>Priority</Trans>}>
				<Select
					value={task.priority?.id ? String(task.priority.id) : "none"}
					onValueChange={(value) =>
						patch({ priorityId: value === "none" ? null : Number(value) })
					}
				>
					<SelectTrigger size="sm" className="h-7 w-full text-xs">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="none">
							<Trans>No priority</Trans>
						</SelectItem>
						{priorities.map((priority) => (
							<SelectItem key={priority.id} value={String(priority.id)}>
								{priority.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</SidebarRow>

			<SidebarRow label={<Trans>Type</Trans>}>
				<Select
					value={task.type?.id ? String(task.type.id) : "none"}
					onValueChange={(value) =>
						patch({ typeId: value === "none" ? null : Number(value) })
					}
				>
					<SelectTrigger size="sm" className="h-7 w-full text-xs">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{availableTypes.map((type) => (
							<SelectItem key={type.id} value={String(type.id)}>
								{type.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</SidebarRow>

			<SidebarRow label={<Trans>Assignee</Trans>}>
				<OpenProjectAssigneeMenu
					assigneeId={task.assignee?.id ?? null}
					users={users}
					onSelect={(assigneeId) => patch({ assigneeId })}
				>
					<Button
						variant="ghost"
						size="sm"
						className="h-7 w-full justify-start gap-2 px-2 text-xs font-normal"
					>
						{task.assignee ? (
							<>
								<Avatar
									size="xs"
									fullName={task.assignee.name}
									image={task.assignee.avatarUrl ?? undefined}
									className="rounded-full"
								/>
								<span className="truncate">{task.assignee.name}</span>
							</>
						) : (
							<>
								<HiOutlineUserCircle className="size-4 text-muted-foreground" />
								<span className="text-muted-foreground">
									<Trans>No assignee</Trans>
								</span>
							</>
						)}
					</Button>
				</OpenProjectAssigneeMenu>
			</SidebarRow>

			<SidebarRow label={<Trans>Responsible</Trans>}>
				<OpenProjectAssigneeMenu
					assigneeId={task.responsible?.id ?? null}
					users={users}
					emptyLabel={<Trans>No responsible</Trans>}
					searchPlaceholder={t({ message: "Set responsible…" })}
					onSelect={(responsibleId) => patch({ responsibleId })}
				>
					<Button
						variant="ghost"
						size="sm"
						className="h-7 w-full justify-start gap-2 px-2 text-xs font-normal"
					>
						{task.responsible ? (
							<span className="truncate">{task.responsible.name}</span>
						) : (
							<span className="text-muted-foreground">
								<Trans>No responsible</Trans>
							</span>
						)}
					</Button>
				</OpenProjectAssigneeMenu>
			</SidebarRow>

			<SidebarRow label={<Trans>Project</Trans>}>
				<div className="px-2 pt-1 text-xs">{task.project.name}</div>
			</SidebarRow>

			<SidebarRow label={<Trans>Version / Sprint</Trans>}>
				<Select
					value={task.version?.id ? String(task.version.id) : "none"}
					onValueChange={(value) =>
						patch({ versionId: value === "none" ? null : Number(value) })
					}
				>
					<SelectTrigger size="sm" className="h-7 w-full text-xs">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="none">
							<Trans>No version</Trans>
						</SelectItem>
						{(versions.data ?? []).map((version) => (
							<SelectItem key={version.id} value={String(version.id)}>
								{version.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</SidebarRow>

			<SidebarRow label={<Trans>Parent task</Trans>}>
				{task.parent ? (
					<Badge variant="outline" className="font-mono text-[11px]">
						{task.parent.key}
						{task.parent.subject ? `: ${task.parent.subject}` : ""}
					</Badge>
				) : (
					<div className="px-2 pt-1 text-xs text-muted-foreground">
						<Trans>No parent</Trans>
					</div>
				)}
			</SidebarRow>

			<SidebarRow label={<Trans>Start date</Trans>}>
				<Input
					type="date"
					value={task.startDate ?? ""}
					onChange={(event) => patch({ startDate: event.target.value || null })}
					className="h-7 text-xs"
				/>
			</SidebarRow>

			<SidebarRow label={<Trans>Due date</Trans>}>
				<Input
					type="date"
					value={task.dueDate ?? ""}
					onChange={(event) => patch({ dueDate: event.target.value || null })}
					className="h-7 text-xs"
				/>
			</SidebarRow>

			<SidebarRow label={<Trans>Progress</Trans>}>
				<div className="flex items-center gap-2">
					<Input
						type="number"
						min={0}
						max={100}
						step={10}
						value={percentageInput ?? String(task.percentageDone ?? 0)}
						onChange={(event) => setPercentageInput(event.target.value)}
						onBlur={() => {
							if (percentageInput === null) return;
							const next = Math.min(
								100,
								Math.max(0, Number(percentageInput) || 0),
							);
							setPercentageInput(null);
							if (next !== (task.percentageDone ?? 0)) {
								patch({ percentageDone: next });
							}
						}}
						className="h-7 w-20 text-xs tabular-nums"
					/>
					<span className="text-xs text-muted-foreground">%</span>
				</div>
			</SidebarRow>

			<div className="mt-4 space-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
				{task.createdAt && (
					<div>
						<Trans>Created</Trans>: {formatDateTime(new Date(task.createdAt))}
					</div>
				)}
				{task.updatedAt && (
					<div>
						<Trans>Updated</Trans>: {formatDateTime(new Date(task.updatedAt))}
					</div>
				)}
				{task.dueDate && (
					<div className="flex items-center gap-1">
						<HiFlag className="size-3" />
						<Trans>Due</Trans>:{" "}
						{formatDate(new Date(`${task.dueDate}T00:00:00`))}
					</div>
				)}
			</div>
		</aside>
	);
}
