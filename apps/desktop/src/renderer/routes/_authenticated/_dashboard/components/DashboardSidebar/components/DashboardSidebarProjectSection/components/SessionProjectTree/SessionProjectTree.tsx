import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { buildChatSessionHandoffPrompt } from "@superset/shared/session-handoff";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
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
	Plus,
	Sparkles,
	Square,
} from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useWorkspaceEvent } from "renderer/hooks/host-service/useWorkspaceEvent";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { AgentRunsSheet } from "renderer/routes/_authenticated/_dashboard/components/AgentRunsSheet";
import {
	getCompanyDirectorClient,
	useCompanyDirectorOverview,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useCompanyDirector";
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
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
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
import { SessionElapsed } from "../SessionElapsed";
import {
	type Destination,
	SessionDestinationDialog,
} from "./components/SessionDestinationDialog";
import { SessionRenameInput } from "./components/SessionRenameInput";
import { SessionRowActions } from "./components/SessionRowActions";
import { sessionLeadKind } from "./components/SessionStatusDot";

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
		void queryClient.invalidateQueries({
			queryKey: ["company-director-overview", activeHostUrl],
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
	const sessionsQuery = useProjectSessions(projectId, true);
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
	const pendingDestination = useRef<Destination | null>(null);
	const [destination, setDestination] = useState<Destination | null>(null);
	const [runsFor, setRunsFor] = useState<ProjectSession | null>(null);

	const sessions = useMemo(
		() => sessionsQuery.data ?? [],
		[sessionsQuery.data],
	);
	const project = projectsQuery.data?.find((item) => item.id === projectId);
	const leadSessionId = project?.leadSessionId ?? null;
	const { roots, aliases } = useMemo(() => {
		const aliases = new Map<string, string>();
		const roots = buildSessionTree(
			sessions.filter(
				(row) =>
					row.sessionId !== leadSessionId && row.sessionKind !== "company_lead",
			),
			aliases,
		);
		for (const row of sessions) {
			const canonical = aliases.get(row.sessionId);
			if (canonical)
				for (const member of row.familySessionIds ?? [])
					aliases.set(member, canonical);
		}
		return { roots, aliases };
	}, [sessions, leadSessionId]);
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
	const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const navigate = useNavigate();
	const sessionsById = useMemo(
		() => new Map(sessions.map((row) => [row.sessionId, row])),
		[sessions],
	);
	const workspaceIds = useMemo(
		() => [...new Set(sessions.map((row) => row.scopeId))],
		[sessions],
	);
	const { isSupported } = useCompanyDirectorOverview();
	const treeRef = useRef<HTMLDivElement>(null);
	const guideRef = useRef<HTMLDivElement>(null);
	const activeRowRef = useRef<HTMLDivElement | null>(null);
	// A terminal or a resumed harness can belong to several historical rows.
	const canonicalActiveId = useMemo(() => {
		const id =
			activeChatIds.sessionId ??
			sessions.find((row) => row.sessionId === activeChatIds.terminalId)
				?.sessionId ??
			sessions.find((row) => matchesActiveChat(activeChatIds, row))?.sessionId;
		return id ? (aliases.get(id) ?? null) : null;
	}, [aliases, activeChatIds, sessions]);
	const activeAncestorIds = useMemo(() => {
		const ancestors = new Set<string>();
		if (canonicalActiveId) {
			const activeId = canonicalActiveId;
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
	}, [canonicalActiveId, sessionsById]);

	useEffect(() => {
		if (!canonicalActiveId) return;
		if (archivedRoots.some((root) => root.sessionId === canonicalActiveId))
			setShowArchive(true);
		activeRowRef.current?.scrollIntoView({ block: "nearest" });
	}, [canonicalActiveId, archivedRoots]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: Selection, expansion and filtering can move the DOM anchor without resizing the tree.
	useLayoutEffect(() => {
		const tree = treeRef.current;
		const guide = guideRef.current;
		if (!tree || !guide) return;
		const row = activeRowRef.current;
		if (!row?.hasAttribute("data-child")) {
			guide.removeAttribute("data-visible");
			return;
		}
		const update = () => {
			const bounds = tree.getBoundingClientRect();
			const selected = row.getBoundingClientRect();
			const x = selected.left - bounds.left - 12.5;
			const y = selected.top - bounds.top + (selected.height - 18) / 2;
			guide.style.transform = `translate3d(${x}px,${y}px,0)`;
			guide.setAttribute("data-visible", "");
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(tree);
		return () => observer.disconnect();
	}, [
		canonicalActiveId,
		collapseOverrides,
		visibleCounts,
		roots,
		showTechnical,
		showArchive,
	]);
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
		if (!activeHostUrl) return false;
		try {
			await getHostServiceClientByUrl(activeHostUrl).sessions.organize.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				// Manually nesting an imported conversation must not reclassify it as a tool run.
				...(input.parentSessionId && session.sessionKind === "dialog"
					? { sessionKind: "dialog" as const }
					: {}),
				...input,
			});
			await Promise.all([
				refresh(),
				queryClient.invalidateQueries({
					queryKey: ["company-director-overview", activeHostUrl],
				}),
				input.projectId
					? queryClient.invalidateQueries({
							queryKey: ["project-sessions", activeHostUrl, input.projectId],
						})
					: Promise.resolve(),
			]);
			return true;
		} catch (error) {
			toast.error(
				t({ message: `Failed to organize session: ${errorMessage(error)}` }),
			);
			return false;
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

	const handleDelegateToDirector = async (session: ProjectSession) => {
		if (!activeHostUrl) return;
		const client = getHostServiceClientByUrl(activeHostUrl);
		try {
			const director = await getCompanyDirectorClient(
				client,
			).getOrCreate.mutate({ title: t({ message: "Coordinator" }) });
			const prompt = t({
				message: `Please review and coordinate this session: ${session.title ?? session.sessionId} (sessionId: ${session.sessionId}, workspaceId: ${session.scopeId})`,
			});
			await client.sessions.send.mutate({
				workspaceId: director.workspaceId,
				sessionId: director.sessionId,
				prompt,
			});
			void queryClient.invalidateQueries({
				queryKey: ["company-director-overview", activeHostUrl],
			});
			void openChatSession({
				scopeId: director.workspaceId,
				sessionId: director.sessionId,
			});
			toast.success(t({ message: "Sent to coordinator" }));
		} catch (error) {
			toast.error(
				t({
					message: `Failed to delegate to coordinator: ${errorMessage(error)}`,
				}),
			);
		}
	};

	const handleOpenAside = async (session: ProjectSession) => {
		if (!activeHostUrl) return;
		try {
			await navigateToWorkspace(session.scopeId, navigate);
			await getHostServiceClientByUrl(activeHostUrl).panes.newTab.mutate({
				workspaceId: session.scopeId,
				sessionId: session.sessionId,
				focus: true,
			});
		} catch (error) {
			toast.error(
				t({ message: `Failed to open beside: ${errorMessage(error)}` }),
			);
		}
	};

	const handleSettleSession = (session: ProjectSession) => {
		if (!activeHostUrl || settlingIds.has(session.sessionId)) return;
		const client = getHostServiceClientByUrl(activeHostUrl);
		setSettlingIds((current) => new Set(current).add(session.sessionId));
		void (async () => {
			try {
				if (!isStopped(session)) {
					await client.sessions.close.mutate({
						workspaceId: session.scopeId,
						sessionId: session.sessionId,
					});
				}
				await client.sessions.organize.mutate({
					workspaceId: session.scopeId,
					sessionId: session.sessionId,
					archived: true,
				});
				await refresh();
				toast.success(t({ message: "Session completed" }), {
					action: {
						label: t({ message: "Undo" }),
						onClick: () => {
							void (async () => {
								reopenChatSession(session.sessionId);
								await client.sessions.organize.mutate({
									workspaceId: session.scopeId,
									sessionId: session.sessionId,
									archived: false,
									...(session.parentSessionId
										? { parentSessionId: session.parentSessionId }
										: {}),
								});
								await refresh();
							})();
						},
					},
				});
			} catch (error) {
				toast.error(
					t({
						message: `Failed to complete session: ${errorMessage(error)}`,
					}),
				);
			} finally {
				setSettlingIds((current) => {
					const next = new Set(current);
					next.delete(session.sessionId);
					return next;
				});
			}
		})();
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
				child.sessionId === canonicalActiveId ||
				activeAncestorIds.has(child.sessionId),
		);
		const { items: visibleChildren, remaining } = paginateSessionChildren(
			node.children,
			Math.max(
				visibleCounts[node.sessionId] ?? SESSION_CHILDREN_PAGE_SIZE,
				activeChildIndex >= 0 ? activeChildIndex + 1 : 0,
			),
		);
		const kind = sessionLeadKind(node);
		const isActiveSession = canonicalActiveId === node.sessionId;
		return (
			<div key={node.sessionId}>
				<ContextMenu>
					<ContextMenuTrigger asChild>
						{/* biome-ignore lint/a11y/useSemanticElements: Row contains a nested collapse toggle button. */}
						<div
							ref={isActiveSession ? activeRowRef : undefined}
							data-child={depth > 0 || undefined}
							data-session-id={node.sessionId}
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
								if (event.target !== event.currentTarget) return;
								if (event.key === "Enter" || event.key === " ") {
									event.preventDefault();
									reopenChatSession(node.sessionId);
									void openChatSession(node);
								}
							}}
							className={cn(
								"session-tree-row",
								node.closedByUser && !isActiveSession && "opacity-50",
								settlingIds.has(node.sessionId) && "session-row-settling",
							)}
						>
							{hasChildren ? (
								<button
									type="button"
									aria-expanded={!isCollapsed}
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
											"size-3 transition-transform motion-reduce:transition-none",
											!isCollapsed && "rotate-90",
										)}
									/>
								</button>
							) : (
								<span className="size-4 shrink-0" aria-hidden />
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
								<span
									className="min-w-0 flex-1 truncate"
									title={node.title ?? undefined}
								>
									{node.title ?? node.sessionId}
								</span>
							)}
							{renamingId !== node.sessionId && (
								<>
									{kind !== "idle" && (
										<span
											className={cn(
												"shrink-0 text-xs",
												kind === "permission"
													? "text-amber-700 dark:text-amber-300"
													: kind === "working"
														? "text-primary"
														: "text-destructive",
											)}
										>
											{kind === "permission" ? (
												<Trans>Needs input</Trans>
											) : kind === "working" ? (
												node.runningSince ? (
													<SessionElapsed start={node.runningSince} />
												) : node.status === "starting" ? (
													<Trans>Starting…</Trans>
												) : (
													<Trans>Working</Trans>
												)
											) : (
												<Trans>Failed</Trans>
											)}
										</span>
									)}
									<SessionRowActions
										disabled={settlingIds.has(node.sessionId)}
									/>
								</>
							)}
						</div>
					</ContextMenuTrigger>
					<ContextMenuContent
						onCloseAutoFocus={(event) => {
							// Open the next focus scope only after Radix releases the menu.
							const next = pendingDestination.current;
							if (!next || next.node.sessionId !== node.sessionId) return;
							event.preventDefault();
							pendingDestination.current = null;
							setDestination(next);
						}}
					>
						{node.relationType !== "archive" && (
							<>
								<ContextMenuItem onSelect={() => void handleOpenAside(node)}>
									<Trans>Open in new tab</Trans>
								</ContextMenuItem>
								{isSupported && (
									<ContextMenuItem
										onSelect={() => void handleDelegateToDirector(node)}
									>
										<Trans>Delegate to coordinator</Trans>
									</ContextMenuItem>
								)}
								<ContextMenuItem onSelect={() => handleSettleSession(node)}>
									<Trans>Done</Trans>
								</ContextMenuItem>
								<ContextMenuSeparator />
							</>
						)}
						{(node.runCount ?? 0) > 0 && (
							<ContextMenuItem onSelect={() => setRunsFor(node)}>
								<Bot className="mr-2 size-4" />
								<Trans>Subagent runs</Trans> · {node.runCount}
							</ContextMenuItem>
						)}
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
						<ContextMenuItem
							onSelect={() => {
								pendingDestination.current = { node, mode: "project" };
							}}
						>
							<FolderInput className="mr-2 size-4" />
							<Trans>Move to project</Trans>
						</ContextMenuItem>
						<ContextMenuItem
							onSelect={() => {
								pendingDestination.current = { node, mode: "parent" };
							}}
						>
							<ListTree className="mr-2 size-4" />
							<Trans>Nest under session</Trans>
						</ContextMenuItem>
						<ContextMenuItem
							onSelect={() => {
								pendingDestination.current = { node, mode: "child" };
							}}
						>
							<Plus className="mr-2 size-4" />
							<Trans>Add existing session</Trans>
						</ContextMenuItem>
						{node.parentSessionId && (
							<ContextMenuItem
								onSelect={() => void organize(node, { parentSessionId: null })}
							>
								<ArrowUp className="mr-2 size-4" />
								<Trans>Promote to root</Trans>
							</ContextMenuItem>
						)}
						<ContextMenuSeparator />
						<ContextMenuItem
							onSelect={() => {
								pendingDestination.current = { node, mode: "repositories" };
							}}
						>
							<GitBranch className="mr-2 size-4" />
							<Trans>Connected repositories</Trans>
						</ContextMenuItem>
					</ContextMenuContent>
				</ContextMenu>
				{hasChildren && !isCollapsed && (
					<div className="session-children">
						{visibleChildren.map((child) => renderNode(child, depth + 1))}
						{remaining > 0 && !isCollapsed && (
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
								className="sidebar-command mx-2 w-[calc(100%-16px)] text-xs text-muted-foreground"
							>
								<Trans>Show more</Trans> · {remaining}
							</button>
						)}
					</div>
				)}
			</div>
		);
	};
	return (
		<div className="relative mb-1" ref={treeRef}>
			{destination && (
				<SessionDestinationDialog
					destination={destination}
					roots={activeRoots}
					project={project}
					projects={projectsQuery.data ?? []}
					onClose={() => setDestination(null)}
					onCreateProject={async (path) => {
						if (!activeHostUrl)
							throw new Error(t({ message: "No active host is connected." }));
						const created = await getHostServiceClientByUrl(
							activeHostUrl,
						).sessionProjects.create.mutate({
							path,
							name: path.split(/[\\/]/).pop() || path,
							repositoryPaths: [],
						});
						await queryClient.invalidateQueries({
							queryKey: ["session-projects", activeHostUrl],
						});
						return created.id;
					}}
					onSave={organize}
				/>
			)}
			<div aria-hidden className="session-guide" ref={guideRef} />
			{activeRoots.map((root) => renderNode(root))}
			{technicalRoots.length > 0 && (
				<div className="mt-1 border-t border-border/50 pt-1">
					<button
						type="button"
						onClick={() => setShowTechnical((value) => !value)}
						className="mx-2 flex h-[30px] w-[calc(100%-1rem)] items-center gap-2 rounded-md px-1 text-xs text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
					>
						<ChevronRight
							className={cn(
								"size-3 transition-transform motion-reduce:transition-none",
								showTechnical && "rotate-90",
							)}
						/>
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
						className="mx-2 flex h-[30px] w-[calc(100%-1rem)] items-center gap-2 rounded-md px-1 text-xs text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
					>
						<ChevronRight
							className={cn(
								"size-3 transition-transform motion-reduce:transition-none",
								showArchive && "rotate-90",
							)}
						/>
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
