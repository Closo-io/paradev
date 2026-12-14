import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Input } from "@superset/ui/input";
import { Textarea } from "@superset/ui/textarea";
import { useState } from "react";
import { HiOutlineUserCircle, HiXMark } from "react-icons/hi2";
import { openProjectTaskToRunnable } from "../../../../../../utils/openProjectTaskToRunnable";
import type {
	OpenProjectPriority,
	OpenProjectStatus,
	OpenProjectTask,
	OpenProjectUser,
} from "../../../../../../utils/openProjectTypes";
import { OpenProjectAssigneeMenu } from "../../../../../OpenProjectAssigneeMenu";
import { RunInWorkspacePopover } from "../../../../../RunInWorkspacePopover";

interface OpenProjectBulkPatch {
	statusId?: number;
	priorityId?: number;
	assigneeId?: number | null;
	dueDate?: string | null;
}

interface OpenProjectBulkBarProps {
	tasks: OpenProjectTask[];
	statuses: OpenProjectStatus[];
	priorities: OpenProjectPriority[];
	users: OpenProjectUser[];
	isUpdating: boolean;
	isCommenting: boolean;
	onClear: () => void;
	onBulkPatch: (patch: OpenProjectBulkPatch) => void;
	onBulkComment: (raw: string) => Promise<void>;
}

export function OpenProjectBulkBar({
	tasks,
	statuses,
	priorities,
	users,
	isUpdating,
	isCommenting,
	onClear,
	onBulkPatch,
	onBulkComment,
}: OpenProjectBulkBarProps) {
	const { t } = useLingui();
	const [commentOpen, setCommentOpen] = useState(false);
	const [commentDraft, setCommentDraft] = useState("");
	const runnableTasks = tasks.map(openProjectTaskToRunnable);

	return (
		<div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-4 py-2">
			<Button
				variant="ghost"
				size="icon-xs"
				onClick={onClear}
				aria-label={t({ message: "Clear selection" })}
			>
				<HiXMark />
			</Button>
			<span className="text-sm font-medium">
				<Plural
					value={tasks.length}
					one="# task selected"
					other="# tasks selected"
				/>
			</span>
			<div className="h-4 w-px shrink-0 bg-border" />

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="outline"
						size="sm"
						className="h-7 text-xs"
						disabled={isUpdating}
					>
						<Trans>Status</Trans>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-52">
					{statuses.map((status) => (
						<DropdownMenuItem
							key={status.id}
							onSelect={() => onBulkPatch({ statusId: status.id })}
						>
							{status.name}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>

			<OpenProjectAssigneeMenu
				assigneeId={null}
				users={users}
				onSelect={(assigneeId) => onBulkPatch({ assigneeId })}
			>
				<Button
					variant="outline"
					size="sm"
					className="h-7 gap-1 text-xs"
					disabled={isUpdating}
				>
					<HiOutlineUserCircle className="size-3.5" />
					<Trans>Assignee</Trans>
				</Button>
			</OpenProjectAssigneeMenu>

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="outline"
						size="sm"
						className="h-7 text-xs"
						disabled={isUpdating}
					>
						<Trans>Priority</Trans>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-52">
					{priorities.map((priority) => (
						<DropdownMenuItem
							key={priority.id}
							onSelect={() => onBulkPatch({ priorityId: priority.id })}
						>
							{priority.name}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>

			<Input
				type="date"
				aria-label={t({ message: "Set due date for selected tasks" })}
				className="h-7 w-36 text-xs"
				disabled={isUpdating}
				onChange={(event) => {
					if (event.target.value) onBulkPatch({ dueDate: event.target.value });
				}}
			/>

			<Button
				variant="outline"
				size="sm"
				className="h-7 text-xs"
				onClick={() => setCommentOpen(true)}
			>
				<Trans>Comment all</Trans>
			</Button>

			<div className="ml-auto flex flex-wrap items-center gap-2">
				<RunInWorkspacePopover
					tasks={runnableTasks}
					mode="combined"
					combinedHeader={t({
						message:
							"Complete the following OpenProject tasks in this workspace:",
					})}
					onComplete={onClear}
					trigger={
						<Button size="sm" className="h-7 text-xs">
							<Trans>In one session</Trans>
						</Button>
					}
				/>
				<RunInWorkspacePopover
					tasks={runnableTasks}
					onComplete={onClear}
					trigger={
						<Button variant="outline" size="sm" className="h-7 text-xs">
							<Trans>In separate sessions</Trans>
						</Button>
					}
				/>
			</div>

			<Dialog open={commentOpen} onOpenChange={setCommentOpen}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>
							<Trans>Add comment to selected tasks</Trans>
						</DialogTitle>
					</DialogHeader>
					<Textarea
						value={commentDraft}
						onChange={(event) => setCommentDraft(event.target.value)}
						placeholder={t({ message: "Write a comment…" })}
						rows={4}
					/>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setCommentOpen(false)}
							disabled={isCommenting}
						>
							<Trans>Cancel</Trans>
						</Button>
						<Button
							disabled={!commentDraft.trim() || isCommenting}
							onClick={async () => {
								await onBulkComment(commentDraft.trim());
								setCommentDraft("");
								setCommentOpen(false);
							}}
						>
							{isCommenting ? (
								<Trans>Posting…</Trans>
							) : (
								<Trans>Post comments</Trans>
							)}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
