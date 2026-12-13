import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { buildChatSessionHandoffPrompt } from "@superset/shared/session-handoff";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import {
	Archive,
	ArchiveRestore,
	ArrowUp,
	Bot,
	ChevronRight,
	FolderInput,
	GitBranch,
	ListTree,
	Pencil,
	Play,
	Settings2,
	Sparkles,
	Square,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceEvent } from "renderer/hooks/host-service/useWorkspaceEvent";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { AgentRunsSheet } from "renderer/routes/_authenticated/_dashboard/components/AgentRunsSheet";
import { SessionProjectLead } from "renderer/routes/_authenticated/_dashboard/components/SessionProjectLead";
import {
	matchesActiveChat,
	useActiveWorkspaceChatSessionId,
} from "renderer/routes/_authenticated/_dashboard/hooks/useActiveWorkspaceChatSessionId";
import {
	type ProjectSession,
	useOpenChatSession,
	useProjectSessions,
	useSessionProjects,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { partitionTechnicalStubSessions } from "renderer/routes/_authenticated/_dashboard/utils/isTechnicalStubSession";
import {
	buildSessionTree,
	paginateSessionChildren,
	SESSION_CHILDREN_PAGE_SIZE,
	type SessionTreeNode,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceActivityMenu/components/SessionHistoryMenu/sessionTree";
import { reopenChatSession } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/closedChatSessions";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	isSessionCollapsed,
	useSessionTreeCollapseStore,
} from "renderer/stores/session-tree-collapse";
import { SessionRenameInput } from "./components/SessionRenameInput";
import { SessionStatusDot } from "./components/SessionStatusDot";

function repositoryLabel(repositoryPath: string): string {
	const parts = repositoryPath.split("/").filter(Boolean);
	return parts[parts.length - 1] ?? repositoryPath;
}

function ProjectSessionEvents({
	workspaceId,
	projectId,
}: {
	workspaceId: string;
	projectId: string;
}) {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	useWorkspaceEvent("chat:sessions-changed", workspaceId, () => {
		void queryClient.invalidateQueries({
			queryKey: ["project-sessions", activeHostUrl, projectId],
		});
	});
	return null;
}

function transcriptFromEnvelopes(
	envelopes: readonly unknown[],
	agentLabel: string,
): string {
	const lines: string[] = [];
	for (const raw of envelopes) {
		const item = (raw as { item?: Record<string, unknown> })?.item;
		if (!item) continue;
		if (item.kind === "user_message" && Array.isArray(item.content)) {
			const text = item.content
				.flatMap((part) =>
					part &&
					typeof part === "object" &&
					(part as { type?: string }).type === "text" &&
					typeof (part as { text?: unknown }).text === "string"
						? [(part as { text: string }).text]
						: [],
				)
				.join(" ")
				.trim();
			if (text) lines.push(`User: ${text}`);
		} else if (item.kind === "agent_message" && typeof item.text === "string") {
			const text = item.text.trim();
			if (text) lines.push(`${agentLabel}: ${text}`);
		}
	}
	return lines.join("\n\n");
}

export function SessionProjectTree({ projectId }: { projectId: string }) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const projectsQuery = useSessionProjects();
	const sessionsQuery = useProjectSessions(projectId);
	const openChatSession = useOpenChatSession();
	const activeChatIds = useActiveWorkspaceChatSessionId();
	const collapseOverrides = useSessionTreeCollapseStore(
		(state) => state.overrides,
	);
	const toggleCollapsedOverride = useSessionTreeCollapseStore(
		(state) => state.toggle,
	);
	const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>(
		{},
	);
	const [renamingId, setRenamingId] = useState<string | null>(null);
	const [renameValue, setRenameValue] = useState("");
	const [runsFor, setRunsFor] = useState<ProjectSession | null>(null);

	const sessions = useMemo(
		() => sessionsQuery.data ?? [],
		[sessionsQuery.data],
	);
	const project = projectsQuery.data?.find((item) => item.id === projectId);
	const leadSessionId = project?.leadSessionId ?? null;
	const roots = useMemo(
		() =>
			buildSessionTree(
				leadSessionId
					? sessions.filter((row) => row.sessionId !== leadSessionId)
					: sessions,
			),
		[sessions, leadSessionId],
	);
	const { visible: activeRoots, technical: technicalRoots } = useMemo(
		() =>
			partitionTechnicalStubSessions(
				roots.filter((node) => node.relationType !== "archive"),
			),
		[roots],
	);
	const archivedRoots = useMemo(
		() => roots.filter((node) => node.relationType === "archive"),
		[roots],
	);
	const [showArchive, setShowArchive] = useState(false);
	const [showTechnical, setShowTechnical] = useState(false);
	const sessionsById = useMemo(
		() => new Map(sessions.map((row) => [row.sessionId, row])),
		[sessions],
	);
	const workspaceIds = useMemo(
		() => [...new Set(sessions.map((row) => row.scopeId))],
		[sessions],
	);
	const activeRowRef = useRef<HTMLDivElement | null>(null);
	const activeKey =
		activeChatIds.sessionId ??
		activeChatIds.terminalId ??
		activeChatIds.harnessSessionId;
	const openRow = activeChatIds.sessionId
		? sessionsById.get(activeChatIds.sessionId)
		: undefined;
	const canonicalActiveId =
		openRow?.relationType === "continuation" && openRow.parentSessionId
			? openRow.parentSessionId
			: null;
	const activeAncestorIds = useMemo(() => {
		const ancestors = new Set<string>();
		const activeIds = new Set(
			[
				canonicalActiveId,
				...sessions.flatMap((row) =>
					matchesActiveChat(activeChatIds, row) ? [row.sessionId] : [],
				),
			].filter((id): id is string => Boolean(id)),
		);
		for (const activeId of activeIds) {
			let current = sessionsById.get(activeId);
			const visited = new Set<string>();
			while (
				current?.parentSessionId &&
				!visited.has(current.parentSessionId)
			) {
				visited.add(current.parentSessionId);
				ancestors.add(current.parentSessionId);
				current = sessionsById.get(current.parentSessionId);
			}
		}
		return ancestors;
	}, [canonicalActiveId, sessions, sessionsById, activeChatIds]);

	useEffect(() => {
		if (!activeKey) return;
		if (
			archivedRoots.some(
				(root) =>
					matchesActiveChat(activeChatIds, root) ||
					root.sessionId === activeChatIds.sessionId,
			)
		) {
			setShowArchive(true);
		}
		activeRowRef.current?.scrollIntoView({ block: "nearest" });
	}, [activeKey, archivedRoots, activeChatIds]);

	if (!project) return null;

	const refresh = async () => {
		await Promise.all([
			queryClient.invalidateQueries({
				queryKey: ["project-sessions", activeHostUrl, projectId],
			}),
			queryClient.invalidateQueries({
				queryKey: ["session-projects", activeHostUrl],
			}),
		]);
	};

	const organize = async (
		session: ProjectSession,
		input: {
			projectId?: string | null;
			parentSessionId?: string | null;
			repositoryPaths?: string[];
		},
	) => {
		if (!activeHostUrl) return;
		try {
			await getHostServiceClientByUrl(activeHostUrl).sessions.organize.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				...input,
			});
			await refresh();
		} catch (error) {
			toast.error(
				t({ message: `Failed to organize session: ${errorMessage(error)}` }),
			);
		}
	};

	const startRename = (session: ProjectSession) => {
		setRenamingId(session.sessionId);
		setRenameValue(session.title ?? "");
	};

	const submitRename = async (session: ProjectSession) => {
		const trimmed = renameValue.trim();
		setRenamingId(null);
		if (!activeHostUrl || !trimmed || trimmed === session.title) return;
		try {
			await getHostServiceClientByUrl(activeHostUrl).sessions.organize.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				title: trimmed,
			});
			await Promise.all([
				refresh(),
				queryClient.invalidateQueries({ queryKey: ["chat-session-title"] }),
			]);
		} catch (error) {
			toast.error(
				t({ message: `Failed to rename session: ${errorMessage(error)}` }),
			);
		}
	};

	const continueInKimi = async (session: ProjectSession) => {
		if (!activeHostUrl) return;
		const client = getHostServiceClientByUrl(activeHostUrl);
		try {
			const page = await client.sessions.read.query({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				limit: 200,
			});
			const transcript = page.ok
				? transcriptFromEnvelopes(page.envelopes, "Claude Code")
				: "";
			const context = transcript.trim()
				? buildChatSessionHandoffPrompt({
						transcript,
						sourceAgentLabel: "Claude Code",
					})
				: undefined;
			reopenChatSession(session.sessionId);
			await client.sessions.transition.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				agent: "kimi",
				kind: "provider_switch",
				notice: t({ message: "Provider changed: Claude Code → Kimi Code" }),
				...(context ? { context } : {}),
			});
			await Promise.all([
				refresh(),
				queryClient.invalidateQueries({
					queryKey: ["acp-chat-session", session.sessionId],
				}),
			]);
			await openChatSession(session);
		} catch (error) {
			toast.error(
				t({ message: `Failed to continue in Kimi: ${errorMessage(error)}` }),
			);
		}
	};

	const isStopped = (session: ProjectSession) =>
		session.live !== undefined
			? !session.live
			: session.closedByUser ||
				session.closedAt !== null ||
				session.status === "dead";

	const toggleStopped = async (session: ProjectSession) => {
		if (!activeHostUrl) return;
		const stopped = isStopped(session);
		const client = getHostServiceClientByUrl(activeHostUrl);
		try {
			reopenChatSession(session.sessionId);
			if (stopped) {
				await openChatSession(session);
			} else {
				await client.sessions.close.mutate({
					workspaceId: session.scopeId,
					sessionId: session.sessionId,
				});
			}
			await Promise.all([
				refresh(),
				queryClient.invalidateQueries({
					queryKey: ["acp-chat-session", session.sessionId],
				}),
				queryClient.invalidateQueries({ queryKey: ["chat-session-title"] }),
			]);
		} catch (error) {
			toast.error(
				stopped
					? t({ message: `Failed to open chat: ${errorMessage(error)}` })
					: t({ message: `Failed to stop chat: ${errorMessage(error)}` }),
			);
		}
	};

	const toggleArchive = async (session: ProjectSession) => {
		if (!activeHostUrl) return;
		const archived = session.relationType === "archive";
		const client = getHostServiceClientByUrl(activeHostUrl);
		try {
			if (!archived && !isStopped(session)) {
				await client.sessions.close.mutate({
					workspaceId: session.scopeId,
					sessionId: session.sessionId,
				});
			}
			await client.sessions.organize.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				archived: !archived,
				...(archived && session.parentSessionId
					? { parentSessionId: session.parentSessionId }
					: {}),
			});
			await Promise.all([
				refresh(),
				queryClient.invalidateQueries({
					queryKey: ["acp-chat-session", session.sessionId],
				}),
			]);
		} catch (error) {
			toast.error(
				t({ message: `Failed to update chat archive: ${errorMessage(error)}` }),
			);
		}
	};

	const toggleCollapsed = (sessionId: string, currentlyCollapsed: boolean) => {
		toggleCollapsedOverride(sessionId, currentlyCollapsed);
		setVisibleCounts((current) => {
			const { [sessionId]: _reset, ...rest } = current;
			return rest;
		});
	};

	const renderNode = (
		node: SessionTreeNode<ProjectSession>,
		depth = 0,
	): ReactNode => {
		const hasChildren = node.children.length > 0;
		const isCollapsed =
			hasChildren &&
			isSessionCollapsed(
				collapseOverrides,
				node.sessionId,
				!activeAncestorIds.has(node.sessionId),
			);
		const activeChildIndex = node.children.findIndex(
			(child) =>
				matchesActiveChat(activeChatIds, child) ||
				child.sessionId === canonicalActiveId,
		);
		const { items: visibleChildren, remaining } = paginateSessionChildren(
			node.children,
			Math.max(
				visibleCounts[node.sessionId] ?? SESSION_CHILDREN_PAGE_SIZE,
				activeChildIndex >= 0 ? activeChildIndex + 1 : 0,
			),
		);
		const isActiveSession =
			matchesActiveChat(activeChatIds, node) ||
			canonicalActiveId === node.sessionId;
		return (
			<div key={node.sessionId}>
				<ContextMenu>
					<ContextMenuTrigger asChild>
						{/* biome-ignore lint/a11y/useSemanticElements: Row contains a nested collapse toggle button. */}
						<div
							ref={isActiveSession ? activeRowRef : undefined}
							role="button"
							tabIndex={0}
							aria-current={isActiveSession ? "true" : undefined}
							onClick={() => {
								if (renamingId !== node.sessionId) {
									reopenChatSession(node.sessionId);
									void openChatSession(node);
								}
							}}
							onDoubleClick={(event) => {
								event.stopPropagation();
								startRename(node);
							}}
							onKeyDown={(event) => {
								if (event.key === "Enter" || event.key === " ") {
									event.preventDefault();
									reopenChatSession(node.sessionId);
									void openChatSession(node);
								}
							}}
							className={cn(
								"group/node mx-2 flex min-h-6.5 cursor-pointer items-center gap-1 rounded-sm py-0.5 pr-1 text-left text-xs outline-none transition-colors hover:bg-fill-hover focus-visible:bg-fill-hover",
								isActiveSession &&
									"bg-fill-selected font-medium text-foreground",
								node.closedByUser && !isActiveSession && "opacity-50",
							)}
							style={{
								paddingLeft: `${depth === 0 ? 4 : 4 + Math.min(depth, 4) * 12}px`,
							}}
						>
							{hasChildren ? (
								<button
									type="button"
									aria-label={
										isCollapsed
											? t({ message: "Expand" })
											: t({ message: "Collapse" })
									}
									onClick={(event) => {
										event.stopPropagation();
										toggleCollapsed(node.sessionId, isCollapsed);
									}}
									className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-fill-selected"
								>
									<ChevronRight
										className={cn(
											"size-3 transition-transform",
											!isCollapsed && "rotate-90",
										)}
									/>
								</button>
							) : (
								<span className="flex size-4 shrink-0 items-center justify-center">
									<SessionStatusDot session={node} />
								</span>
							)}
							{renamingId === node.sessionId ? (
								<SessionRenameInput
									value={renameValue}
									ariaLabel={t({ message: "Session name" })}
									onChange={setRenameValue}
									onSubmit={() => void submitRename(node)}
									onCancel={() => setRenamingId(null)}
								/>
							) : (
								<span className="min-w-0 flex-1 truncate text-foreground/90">
									{node.title ?? node.sessionId}
								</span>
							)}
							{(node.runCount ?? 0) > 0 && renamingId !== node.sessionId && (
								<button
									type="button"
									title={t({ message: "Subagent runs" })}
									onClick={(event) => {
										event.stopPropagation();
										setRunsFor(node);
									}}
									className="flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-fill-selected hover:text-foreground"
								>
									<Bot className="size-3" />
									{node.runCount}
								</button>
							)}
						</div>
					</ContextMenuTrigger>
					<ContextMenuContent>
						<ContextMenuItem onSelect={() => startRename(node)}>
							<Pencil className="mr-2 size-4" />
							<Trans>Rename</Trans>
						</ContextMenuItem>
						<ContextMenuItem onSelect={() => void continueInKimi(node)}>
							<Sparkles className="mr-2 size-4" />
							<Trans>Continue in Kimi</Trans>
						</ContextMenuItem>
						<ContextMenuItem onSelect={() => void toggleStopped(node)}>
							{isStopped(node) ? (
								<>
									<Play className="mr-2 size-4" />
									<Trans>Open chat</Trans>
								</>
							) : (
								<>
									<Square className="mr-2 size-4" />
									<Trans>Stop chat</Trans>
								</>
							)}
						</ContextMenuItem>
						<ContextMenuItem onSelect={() => void toggleArchive(node)}>
							{node.relationType === "archive" ? (
								<>
									<ArchiveRestore className="mr-2 size-4" />
									<Trans>Restore from archive</Trans>
								</>
							) : (
								<>
									<Archive className="mr-2 size-4" />
									<Trans>Archive chat</Trans>
								</>
							)}
						</ContextMenuItem>
						<ContextMenuSeparator />
						<ContextMenuSub>
							<ContextMenuSubTrigger>
								<FolderInput className="mr-2 size-4" />
								<Trans>Move to project</Trans>
							</ContextMenuSubTrigger>
							<ContextMenuSubContent>
								{(projectsQuery.data ?? []).map((target) => (
									<ContextMenuItem
										key={target.id}
										disabled={target.id === node.projectId}
										onSelect={() =>
											void organize(node, {
												projectId: target.id,
												parentSessionId: null,
											})
										}
									>
										{target.name}
									</ContextMenuItem>
								))}
							</ContextMenuSubContent>
						</ContextMenuSub>
						<ContextMenuSub>
							<ContextMenuSubTrigger>
								<ListTree className="mr-2 size-4" />
								<Trans>Nest under session</Trans>
							</ContextMenuSubTrigger>
							<ContextMenuSubContent className="max-h-72 overflow-y-auto">
								{sessions
									.filter(
										(candidate) =>
											candidate.sessionId !== node.sessionId &&
											candidate.sessionKind !== "project_lead",
									)
									.map((candidate) => (
										<ContextMenuItem
											key={candidate.sessionId}
											disabled={candidate.sessionId === node.parentSessionId}
											onSelect={() =>
												void organize(node, {
													parentSessionId: candidate.sessionId,
												})
											}
										>
											{candidate.title ?? candidate.sessionId}
										</ContextMenuItem>
									))}
							</ContextMenuSubContent>
						</ContextMenuSub>
						{node.parentSessionId && (
							<ContextMenuItem
								onSelect={() => void organize(node, { parentSessionId: null })}
							>
								<ArrowUp className="mr-2 size-4" />
								<Trans>Promote to root</Trans>
							</ContextMenuItem>
						)}
						<ContextMenuSeparator />
						<ContextMenuSub>
							<ContextMenuSubTrigger>
								<GitBranch className="mr-2 size-4" />
								<Trans>Connected repositories</Trans>
							</ContextMenuSubTrigger>
							<ContextMenuSubContent>
								{project.repositoryPaths.length === 0 ? (
									<ContextMenuItem disabled>
										<Trans>No repositories in project</Trans>
									</ContextMenuItem>
								) : (
									project.repositoryPaths.map((repositoryPath) => {
										const connected =
											node.repositoryPaths.includes(repositoryPath);
										return (
											<ContextMenuItem
												key={repositoryPath}
												onSelect={() =>
													void organize(node, {
														repositoryPaths: connected
															? node.repositoryPaths.filter(
																	(path) => path !== repositoryPath,
																)
															: [...node.repositoryPaths, repositoryPath],
													})
												}
											>
												<span className="mr-2 inline-block w-3">
													{connected ? "✓" : ""}
												</span>
												{repositoryLabel(repositoryPath)}
											</ContextMenuItem>
										);
									})
								)}
							</ContextMenuSubContent>
						</ContextMenuSub>
					</ContextMenuContent>
				</ContextMenu>
				{hasChildren && !isCollapsed && (
					<div>
						{visibleChildren.map((child) => renderNode(child, depth + 1))}
						{remaining > 0 && (
							<button
								type="button"
								onClick={(event) => {
									event.stopPropagation();
									setVisibleCounts((current) => ({
										...current,
										[node.sessionId]:
											(current[node.sessionId] ?? SESSION_CHILDREN_PAGE_SIZE) +
											SESSION_CHILDREN_PAGE_SIZE,
									}));
								}}
								className="mx-2 flex h-6 w-[calc(100%-1rem)] items-center gap-1 rounded-sm px-1 text-[11px] text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
								style={{
									paddingLeft: `${4 + Math.min(depth + 1, 4) * 12}px`,
								}}
							>
								<Trans>Show 10 more · {remaining} left</Trans>
							</button>
						)}
					</div>
				)}
			</div>
		);
	};

	return (
		<div className="mt-0.5 mb-1">
			<SessionProjectLead
				project={project}
				sessions={sessions}
				variant="sidebar"
			/>
			{activeRoots.map((root) => renderNode(root))}
			{technicalRoots.length > 0 && (
				<div className="mt-1 border-t border-border/50 pt-1">
					<button
						type="button"
						onClick={() => setShowTechnical((value) => !value)}
						className="mx-2 flex h-6 w-[calc(100%-1rem)] items-center gap-1.5 rounded-sm px-1 text-[11px] text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
					>
						<ChevronRight
							className={cn(
								"size-3 transition-transform",
								showTechnical && "rotate-90",
							)}
						/>
						<Settings2 className="size-3" />
						<Trans>Technical sessions</Trans> ({technicalRoots.length})
					</button>
					{showTechnical && technicalRoots.map((root) => renderNode(root))}
				</div>
			)}
			{archivedRoots.length > 0 && (
				<div className="mt-1 border-t border-border/50 pt-1">
					<button
						type="button"
						onClick={() => setShowArchive((value) => !value)}
						className="mx-2 flex h-6 w-[calc(100%-1rem)] items-center gap-1.5 rounded-sm px-1 text-[11px] text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
					>
						<ChevronRight
							className={cn(
								"size-3 transition-transform",
								showArchive && "rotate-90",
							)}
						/>
						<Archive className="size-3" />
						<Trans>Archive</Trans> ({archivedRoots.length})
					</button>
					{showArchive && archivedRoots.map((root) => renderNode(root))}
				</div>
			)}
			{runsFor && (
				<AgentRunsSheet
					workspaceId={runsFor.scopeId}
					sessionId={runsFor.sessionId}
					open={runsFor !== null}
					onOpenChange={(open) => {
						if (!open) setRunsFor(null);
					}}
				/>
			)}
			{workspaceIds.map((workspaceId) => (
				<ProjectSessionEvents
					key={workspaceId}
					workspaceId={workspaceId}
					projectId={projectId}
				/>
			))}
		</div>
	);
}
