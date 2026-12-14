import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { cn } from "@superset/ui/utils";
import { Check, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type {
	ProjectSession,
	SessionProject,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import type { SessionTreeNode } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceActivityMenu/components/SessionHistoryMenu/sessionTree";
import { sessionChoices } from "./sessionChoices";

export type Destination = {
	node: ProjectSession;
	mode: "parent" | "child" | "project" | "repositories";
};
export function SessionDestinationDialog({
	destination: { node, mode },
	roots,
	projects,
	project,
	onClose,
	onSave,
	onCreateProject,
}: {
	destination: Destination;
	roots: SessionTreeNode<ProjectSession>[];
	projects: SessionProject[];
	project: SessionProject;
	onClose: () => void;
	onCreateProject: (path: string) => Promise<string>;
	onSave: (
		row: ProjectSession,
		input: {
			parentSessionId?: string | null;
			projectId?: string;
			repositoryPaths?: string[];
		},
	) => Promise<boolean>;
}) {
	const { t } = useLingui();
	const [search, setSearch] = useState("");
	const [selected, setSelected] = useState<string | null>(null);
	const [collapsed, setCollapsed] = useState(new Set<string>());
	const [newProject, setNewProject] = useState<string>();
	const [paths, setPaths] = useState(node.repositoryPaths);
	const [added, setAdded] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const browse = electronTrpc.window.selectDirectory.useMutation();
	const [browseError, setBrowseError] = useState<string>();
	const query = search.trim().toLocaleLowerCase();
	const tree = mode === "parent" || mode === "child";
	const repositories = mode === "repositories";
	const title =
		mode === "parent"
			? t({ message: "Nest under session" })
			: mode === "child"
				? t({ message: "Add existing session" })
				: repositories
					? t({ message: "Connected repositories" })
					: t({ message: "Move to project" });
	const choices = useMemo(
		() => sessionChoices(roots, node.sessionId, mode === "child"),
		[roots, node.sessionId, mode],
	);
	const items = useMemo(() => {
		if (mode === "repositories")
			return Array.from(
				new Set([
					...project.repositoryPaths,
					...node.repositoryPaths,
					...added,
				]),
			).map((path) => ({
				id: path,
				title: path.split("/").pop() || path,
				context: path,
				disabled: false,
			}));
		if (mode === "project")
			return [
				...projects,
				...(newProject
					? [
							{
								id: newProject,
								path: newProject,
								name: newProject.split(/[\\/]/).pop() || newProject,
							},
						]
					: []),
			].map((item) => ({
				id: item.id,
				title: item.name,
				context: item.path,
				disabled: item.id === project.id,
			}));
		return choices.map(({ row, parents, invalid }) => ({
			id: row.sessionId,
			title: row.title || row.sessionId,
			context: parents.map((item) => item.title || item.sessionId).join(" › "),
			disabled:
				invalid ||
				(mode === "parent"
					? node.parentSessionId === row.sessionId
					: row.parentSessionId === node.sessionId),
		}));
	}, [mode, choices, node, project, projects, added, newProject]);
	const shown = items
		.map((item, index) => ({ ...item, index }))
		.filter((item, i) =>
			query
				? [item.title, item.id, item.context].some((part) =>
						part.toLocaleLowerCase().includes(query),
					)
				: !tree ||
					!choices[i].parents.some((parent) => collapsed.has(parent.sessionId)),
		);
	const current = items.find((item) => item.id === selected);
	const changed = repositories
		? paths.length !== node.repositoryPaths.length ||
			paths.some((p) => !node.repositoryPaths.includes(p))
		: !!current && !current.disabled;
	const save = async () => {
		if (!changed || busy) return;
		setBusy(true);
		try {
			const row =
				mode === "child"
					? choices.find((item) => item.row.sessionId === selected)?.row
					: node;
			if (!row) return;
			if (mode === "project" && newProject && selected === newProject) {
				const id = await onCreateProject(newProject);
				setNewProject(undefined);
				setSelected(id);
				return;
			}
			const projectId = selected;

			const input = repositories
				? { repositoryPaths: paths }
				: mode === "project"
					? { projectId: projectId ?? undefined, parentSessionId: null }
					: { parentSessionId: mode === "child" ? node.sessionId : selected };
			if (await onSave(row, input)) onClose();
		} catch (error) {
			setBrowseError(errorMessage(error));
		} finally {
			setBusy(false);
		}
	};
	const add = async () => {
		setBrowseError(undefined);
		try {
			const result = await browse.mutateAsync({
				title:
					mode === "project"
						? t({ message: "Add project" })
						: t({ message: "Add repository" }),
				defaultPath: project.path,
			});
			const path = result.path;
			if (result.canceled || !path) return;
			if (mode === "project") {
				const existing = projects.find((p) => p.path === path);
				setNewProject(existing ? undefined : path);
				setSelected(existing?.id ?? path);
				setSearch("");
				return;
			}
			setAdded((prev) => [path, ...prev.filter((p) => p !== path)]);
			setPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
			setSearch("");
		} catch (err) {
			setBrowseError(errorMessage(err));
		}
	};
	return (
		<Dialog
			open
			onOpenChange={(v) => {
				if (!v && !busy) onClose();
			}}
		>
			<DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[90vh] gap-3 overflow-hidden p-5 sm:max-w-[560px]">
				<DialogHeader className="min-w-0 pr-6">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription className="line-clamp-2 break-words text-sm">
						{project.name} › {node.title || node.sessionId}
					</DialogDescription>
				</DialogHeader>
				<div className="flex min-w-0 items-center gap-2">
					<Input
						className="min-w-0 flex-1 text-sm"
						type="search"
						placeholder={t({ message: "Search" })}
						aria-label={t({ message: "Search" })}
						value={search}
						onChange={(e) => {
							setSearch(e.target.value);
							setSelected(null);
						}}
					/>
					{tree && !query && (
						<Button
							variant="ghost"
							size="sm"
							onClick={() =>
								setCollapsed(
									collapsed.size
										? new Set()
										: new Set(
												choices
													.filter((c) => c.hasChildren)
													.map((c) => c.row.sessionId),
											),
								)
							}
						>
							{collapsed.size ? (
								<Trans>Expand all</Trans>
							) : (
								<Trans>Collapse all</Trans>
							)}
						</Button>
					)}
				</div>
				<div
					key={query}
					className="h-[min(40vh,340px)] min-w-0 overflow-y-auto overscroll-contain border-y py-1"
				>
					{!shown.length && (
						<p className="p-5 text-center text-sm text-muted-foreground">
							<Trans>No matches</Trans>
						</p>
					)}
					{shown.map((item) => {
						const branch = tree ? choices[item.index] : null;
						const checked = repositories
							? paths.includes(item.id)
							: item.id === selected;
						const currentParent =
							mode === "parent" && node.parentSessionId === item.id;
						const expanded = !collapsed.has(item.id);
						return (
							<div
								key={item.id}
								className="flex min-w-0 items-center"
								style={{
									paddingLeft:
										branch && !query
											? Math.min(branch.parents.length, 7) * 16
											: 0,
								}}
							>
								{branch &&
									!query &&
									(branch.hasChildren ? (
										<button
											type="button"
											aria-expanded={expanded}
											aria-label={item.title}
											className="grid size-6 shrink-0 place-items-center rounded hover:bg-fill-hover"
											onClick={() => {
												const next = new Set(collapsed);
												if (expanded) next.add(item.id);
												else next.delete(item.id);
												setCollapsed(next);
											}}
										>
											<ChevronRight
												className={cn(
													"size-3.5 transition-transform motion-reduce:transition-none",
													expanded && "rotate-90",
												)}
											/>
										</button>
									) : (
										<span className="size-6 shrink-0" />
									))}
								<button
									type="button"
									disabled={busy || item.disabled}
									aria-pressed={checked}
									title={[item.context, item.title].filter(Boolean).join(" › ")}
									className={cn(
										"flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors enabled:hover:bg-fill-hover disabled:text-muted-foreground motion-reduce:transition-none",
										checked && "bg-primary/10 text-primary",
									)}
									onClick={() =>
										repositories
											? setPaths((prev) =>
													prev.includes(item.id)
														? prev.filter((p) => p !== item.id)
														: [...prev, item.id],
												)
											: setSelected(item.id)
									}
								>
									<span className="min-w-0 flex-1">
										<span className="block truncate">{item.title}</span>
										{item.context && (query || !tree) && (
											<span className="block truncate text-xs text-muted-foreground">
												{item.context}
											</span>
										)}
									</span>
									{currentParent ? (
										<span className="text-xs">
											<Trans>Parent session</Trans>
										</span>
									) : checked ? (
										<Check className="size-4 shrink-0" />
									) : null}
								</button>
							</div>
						);
					})}
				</div>
				{browseError && (
					<p role="alert" className="text-sm text-destructive">
						{browseError}
					</p>
				)}
				<div className="flex min-w-0 items-center gap-2">
					{repositories || mode === "project" ? (
						<Button
							variant="ghost"
							size="sm"
							disabled={busy || browse.isPending}
							onClick={() => void add()}
						>
							<Plus className="size-4" />
							{mode === "project" ? (
								<Trans>Add project</Trans>
							) : (
								<Trans>Add repository</Trans>
							)}
						</Button>
					) : (
						<span
							className="min-w-0 truncate text-xs text-muted-foreground"
							title={current?.title}
						>
							{current?.title}
						</span>
					)}
					<Button
						className="ml-auto"
						variant="ghost"
						size="sm"
						disabled={busy}
						onClick={onClose}
					>
						<Trans>Cancel</Trans>
					</Button>
					<Button
						size="sm"
						onClick={() => void save()}
						disabled={busy || !changed}
					>
						{mode === "project" && !!newProject && selected === newProject ? (
							<Trans>Create project</Trans>
						) : repositories ? (
							<Trans>Save</Trans>
						) : mode === "child" ? (
							<Trans>Add</Trans>
						) : (
							<Trans>Move</Trans>
						)}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
