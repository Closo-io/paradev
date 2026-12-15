import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	isClosoTracker,
	isFeatureTask,
	withAtlasChecklist,
} from "@superset/shared/open-project";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { Kbd, KbdGroup } from "@superset/ui/kbd";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { HiOutlineUserCircle, HiXMark } from "react-icons/hi2";
import { MarkdownEditor } from "renderer/components/MarkdownEditor";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useOpenProjectMeta } from "../../hooks/useOpenProjectMeta";
import { OpenProjectAssigneeMenu } from "../OpenProjectAssigneeMenu";

interface CreateOpenProjectTaskDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	defaultProjectId?: number | null;
}

export function CreateOpenProjectTaskDialog({
	open,
	onOpenChange,
	defaultProjectId = null,
}: CreateOpenProjectTaskDialogProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const utils = cloudTrpc.useUtils();
	const titleInputRef = useRef<HTMLInputElement>(null);
	const { statuses, priorities, types, users } = useOpenProjectMeta(open);
	const projects = cloudTrpc.openProject.listProjects.useQuery(undefined, {
		enabled: open,
		staleTime: 5 * 60_000,
	});

	const [projectId, setProjectId] = useState<number | null>(defaultProjectId);
	const [subject, setSubject] = useState("");
	const config = cloudTrpc.openProject.getConfig.useQuery(undefined, {
		enabled: open,
		staleTime: 60000,
	});
	const closo = isClosoTracker(config.data?.config?.baseUrl);
	const [feature, setFeature] = useState(false);
	const [description, setDescription] = useState("");
	const [typeId, setTypeId] = useState<number | null>(null);
	const [statusId, setStatusId] = useState<number | null>(null);
	const [priorityId, setPriorityId] = useState<number | null>(null);
	const [assigneeId, setAssigneeId] = useState<number | null>(null);
	const [dueDate, setDueDate] = useState("");

	const projectTypes = cloudTrpc.openProject.listProjectTypes.useQuery(
		{ projectId: projectId ?? 0 },
		{ enabled: open && projectId !== null, staleTime: 5 * 60_000 },
	);
	const availableTypes =
		projectTypes.data && projectTypes.data.length > 0
			? projectTypes.data
			: types;

	useEffect(() => {
		if (open) {
			if (projectId === null && projects.data?.[0]) {
				setProjectId(defaultProjectId ?? projects.data[0].id);
			}
			if (!typeId && availableTypes[0]) {
				const preferred =
					availableTypes.find((type) =>
						/^(task|задача|завдання)$/i.test(type.name.trim()),
					) ?? availableTypes[0];
				setTypeId(preferred.id);
			}
			return;
		}
		setProjectId(defaultProjectId);
		setSubject("");
		setDescription("");
		setFeature(false);
		setTypeId(null);
		setStatusId(null);
		setPriorityId(null);
		setAssigneeId(null);
		setDueDate("");
	}, [
		open,
		projects.data,
		defaultProjectId,
		availableTypes,
		projectId,
		typeId,
	]);

	const createMutation = cloudTrpc.openProject.createTask.useMutation({
		onSuccess: (task) => {
			void utils.openProject.listTasks.invalidate();
			onOpenChange(false);
			toast.success(t({ message: `Created ${task.key}` }));
			navigate({
				to: "/tasks/openproject/$taskId",
				params: { taskId: String(task.id) },
			});
		},
		onError: (error) =>
			toast.error(
				errorMessage(
					error,
					t({ message: "Failed to create OpenProject task" }),
				),
			),
	});

	const assignee = users.find((user) => user.id === assigneeId) ?? null;
	const required = isFeatureTask(
		availableTypes.find((item) => item.id === typeId)?.name,
		subject,
	);
	const atlas = closo && (feature || required);
	const canSubmit =
		subject.trim().length > 0 &&
		projectId !== null &&
		!createMutation.isPending;

	const handleCreate = () => {
		if (!canSubmit || projectId === null) return;
		createMutation.mutate({
			projectId,
			subject: subject.trim(),
			description: atlas
				? withAtlasChecklist(description.trim())
				: description.trim() || undefined,
			...(typeId !== null ? { typeId } : {}),
			...(statusId !== null ? { statusId } : {}),
			...(priorityId !== null ? { priorityId } : {}),
			...(assigneeId !== null ? { assigneeId } : {}),
			...(dueDate ? { dueDate } : {}),
		});
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				showCloseButton={false}
				className="!top-[calc(50%-min(35vh,320px))] !-translate-y-0 flex max-h-[min(78vh,680px)] flex-col gap-0 overflow-hidden bg-popover p-0 text-popover-foreground sm:max-w-[720px]"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					titleInputRef.current?.focus();
				}}
			>
				<DialogHeader className="sr-only">
					<DialogTitle>
						<Trans>Create OpenProject task</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>Create a new work package in OpenProject.</Trans>
					</DialogDescription>
				</DialogHeader>

				<div className="flex items-center justify-between border-b px-4 py-2.5">
					<span className="text-sm font-medium">
						<Trans>New OpenProject task</Trans>
					</span>
					<DialogClose asChild>
						<button
							type="button"
							className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
							aria-label={t({ message: "Close" })}
						>
							<HiXMark className="size-4" />
						</button>
					</DialogClose>
				</div>

				<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
					<Select
						value={projectId ? String(projectId) : undefined}
						onValueChange={(value) => setProjectId(Number(value))}
					>
						<SelectTrigger size="sm" className="w-fit max-w-72 text-xs">
							<SelectValue placeholder={t({ message: "Select project" })} />
						</SelectTrigger>
						<SelectContent>
							{(projects.data ?? []).map((project) => (
								<SelectItem key={project.id} value={String(project.id)}>
									{project.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>

					<input
						ref={titleInputRef}
						type="text"
						value={subject}
						onChange={(event) => setSubject(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
								event.preventDefault();
								handleCreate();
							}
						}}
						placeholder={t({ message: "Task subject" })}
						className="w-full bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:text-muted-foreground/60"
					/>
					<MarkdownEditor
						content={description}
						onChange={setDescription}
						placeholder={t({ message: "Add description..." })}
						editorClassName="min-h-[160px] text-sm leading-relaxed"
						onModEnter={handleCreate}
					/>
					{closo && (
						<div className="rounded-lg bg-muted/60 px-3 py-2.5">
							<label className="flex items-center gap-2 text-sm font-medium">
								<input
									type="checkbox"
									className="size-3.5 accent-primary"
									checked={required || feature}
									disabled={required}
									onChange={(e) => setFeature(e.target.checked)}
								/>
								<Trans>New feature</Trans>
							</label>
							{atlas && (
								<p className="mt-1 pl-5 text-xs leading-5 text-muted-foreground">
									<Trans>
										Before closing, update Atlas with an example and link the
										article.
									</Trans>
								</p>
							)}
						</div>
					)}
					<div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
						<Select
							value={typeId ? String(typeId) : undefined}
							onValueChange={(value) => setTypeId(Number(value))}
						>
							<SelectTrigger size="sm" className="h-8 w-full text-xs">
								<SelectValue placeholder={t({ message: "Type" })} />
							</SelectTrigger>
							<SelectContent>
								{availableTypes.map((type) => (
									<SelectItem key={type.id} value={String(type.id)}>
										{type.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Select
							value={statusId ? String(statusId) : "default"}
							onValueChange={(value) =>
								setStatusId(value === "default" ? null : Number(value))
							}
						>
							<SelectTrigger size="sm" className="h-8 w-full text-xs">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="default">
									<Trans>Default status</Trans>
								</SelectItem>
								{statuses.map((status) => (
									<SelectItem key={status.id} value={String(status.id)}>
										{status.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Select
							value={priorityId ? String(priorityId) : "default"}
							onValueChange={(value) =>
								setPriorityId(value === "default" ? null : Number(value))
							}
						>
							<SelectTrigger size="sm" className="h-8 w-full text-xs">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="default">
									<Trans>Default priority</Trans>
								</SelectItem>
								{priorities.map((priority) => (
									<SelectItem key={priority.id} value={String(priority.id)}>
										{priority.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Input
							type="date"
							aria-label={t({ message: "Due date" })}
							value={dueDate}
							onChange={(event) => setDueDate(event.target.value)}
							className="h-8 text-xs"
						/>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<OpenProjectAssigneeMenu
							assigneeId={assigneeId}
							users={users}
							onSelect={setAssigneeId}
						>
							<Button variant="outline" size="sm" className="h-8 gap-1.5">
								{assignee ? (
									<Avatar
										size="xs"
										fullName={assignee.name}
										image={assignee.avatarUrl ?? undefined}
										className="rounded-full"
									/>
								) : (
									<HiOutlineUserCircle className="size-4" />
								)}
								{assignee?.name ?? t({ message: "Assignee" })}
							</Button>
						</OpenProjectAssigneeMenu>
					</div>
				</div>

				<DialogFooter className="flex-row items-center justify-end border-t px-4 py-3">
					<Button
						onClick={handleCreate}
						disabled={!canSubmit}
						className="h-9 rounded-full px-5 text-sm"
					>
						{createMutation.isPending ? (
							<Trans>Creating…</Trans>
						) : (
							<Trans>Create task</Trans>
						)}
						{!createMutation.isPending && (
							<KbdGroup className="ml-1.5 opacity-70">
								<Kbd className="h-4 min-w-4 bg-primary-foreground/15 text-[10px] text-primary-foreground">
									⌘
								</Kbd>
								<Kbd className="h-4 min-w-4 bg-primary-foreground/15 text-[10px] text-primary-foreground">
									↵
								</Kbd>
							</KbdGroup>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
