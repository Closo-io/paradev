import { Trans, useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset, deriveTimeline } from "@superset/chat/core";
import { AGENT_DEFAULT_MODE, type UserContent } from "@superset/chat/protocol";
import { errorMessage } from "@superset/i18n/errors";
import { getAgentModelSupport } from "@superset/shared/agent-models";
import { hostRemembersChatSelections } from "@superset/shared/host-version";
import {
	buildChatRewindPrompt,
	buildChatSessionHandoffPrompt,
} from "@superset/shared/session-handoff";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useWorkspaceClient } from "@superset/workspace-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostServiceInfo } from "renderer/hooks/host-service/useHostServiceInfo";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceEvent } from "renderer/hooks/host-service/useWorkspaceEvent";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { useAgentConfigs } from "renderer/hooks/useAgentConfigs";
import { useAgentModelCatalog } from "renderer/hooks/useAgentModelCatalog";
import { useHostChatPresets } from "renderer/hooks/useHostChatSupport";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { electronQueryClient } from "renderer/providers/ElectronTRPCProvider";
import { useVisibleProviders } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/hooks/useVisibleProviders";
import type { AgentChoice } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/types";
import {
	isCodingAgentId,
	useAgentInstallRunning,
} from "renderer/routes/_authenticated/components/CodingAgentSetup";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { isUnrestrictedMode } from "renderer/routes/_authenticated/utils/isUnrestrictedMode";
import { useChatTurnSnapshotsEnabled } from "renderer/stores/chat-turn-snapshots";
import { useProviderFallbackStore } from "renderer/stores/provider-fallback";
import { StoredChatTranscript } from "../../../../../../components/StoredChatTranscript";
import type { OpenFile } from "../../../../../../types";
import { saveLastChatAgent } from "../../../../../../utils/lastChatAgent";
import { useForkChatSession } from "../../../../hooks/useForkChatSession";
import { chatDraftKey } from "../../../../utils/chatDraftKey";
import {
	forgetSavedChatMode,
	freshStartMode,
	readSavedChatMode,
} from "../../../../utils/savedChatMode";
import { PendingPromptsView } from "../../../ChatSession/components/PendingPromptsView";
import { SessionView } from "../../../ChatSession/components/SessionView";
import { useSessionClient } from "../../../ChatSession/hooks/useSessionClient";
import type {
	OpenDiff,
	OpenLink,
	OpenPage,
} from "../../../ChatSession/providers/ChatPaneActionsProvider";
import type {
	ChatEditRequest,
	ChatForkTarget,
} from "../../../ChatSession/types";
import { carryReaderPosition } from "../../../ChatSession/utils/carriedReaderPosition";
import { buildChatHandoffTranscript } from "../../../ChatSession/utils/chatHandoffTranscript";
import type { StartFailure } from "../../../ChatSession/utils/startFailure";
import { useForkChat } from "../../hooks/useForkChat";
import { AcpRecovery } from "./components/AcpRecovery";
import { AgentMissingCard } from "./components/AgentMissingCard";
import {
	ChatHistoryState,
	hasMeaningfulChatHistory,
} from "./components/ChatHistoryState";
import { CloudLaunchStatus } from "./components/CloudLaunchStatus";
import { DraftChat } from "./components/DraftChat";
import { MoveProgress } from "./components/MoveProgress";
import {
	StoppedChatBanner,
	stoppedBannerKind,
} from "./components/StoppedChatBanner";
import {
	type ProviderReplacement,
	UnavailableProviderCard,
} from "./components/UnavailableProviderCard";
import { useChatSessionLiveness } from "./hooks/useChatSessionLiveness";
import { useCloudLaunchHold } from "./hooks/useCloudLaunchHold";
import { useLocalStoredChatSnapshot } from "./hooks/useLocalStoredChatSnapshot";
import { useReplacementSession } from "./hooks/useReplacementSession";
import { useSandboxHostReady } from "./hooks/useSandboxHostReady";
import { useSessionGoneHandoff } from "./hooks/useSessionGoneHandoff";
import { useStoredChatSnapshot } from "./hooks/useStoredChatSnapshot";
import { chatStartFailure } from "./utils/chatStartFailure";
import { closeChatForAccountSwitch } from "./utils/closeChatForAccountSwitch";
import { createWhenReachable } from "./utils/createWhenReachable";
import { loadUnsentPrompts } from "./utils/loadUnsentPrompts";
import { missingCodingAgent } from "./utils/missingCodingAgent";
import { resolveProviderAvailability } from "./utils/providerAvailability";
import {
	type SessionInfo,
	sessionInfoFromState,
} from "./utils/sessionInfoFromState";
import {
	isChatCreateWatched,
	sharedChatCreate,
	watchChatCreate,
} from "./utils/sharedChatCreate";
import { warmTranscript } from "./utils/warmTranscript";

/**
 * A chat bridged to an agent session, resumed by its session id. `agent` comes
 * from the pane: the terminal it may have come from is stopped.
 */
const REPLACEMENT_TIMEOUT_MS = 30_000;

export interface AgentSwitchTarget {
	presetId: string;
	label: string;
	model: { id: string; label: string } | null;
	modeId: string | undefined;
	handoffPrompt: string | null;
}

export function AcpChatPane({
	agent,
	awaitingMove,
	onMoveArrived,
	draftId,
	isActive,
	onSessionInfo,
	onPendingPromptsSent,
	onLaunchPromptDelivered,
	onLaunchMoved,
	onLaunchedInTerminal,
	onQueuePrompt,
	onOpenDiff,
	onRestoreQueuedPrompts,
	onOpenFile,
	onOpenPage,
	onOpenLink,
	getOpenFilePaths,
	onOpenHistory,
	onNewChat,
	onModeChange,
	onSessionCreated,
	onSwitchAgent,
	onProviderSwitchHandled,
	onCancelProviderSwitch,
	onProviderSwitched,
	onOpenForkedChat,
	onRewound,
	pendingPrompts,
	pendingProviderSwitch,
	launching = false,
	launchPrompt,
	sessionId,
	terminalId,
	workspaceId,
	modelId,
	effortId,
	modeId,
}: {
	workspaceId: string;
	terminalId: string;
	draftId?: string;
	/** `sessionId` is absent until the agent has run a turn to report one. */
	agent: { id: string; sessionId?: string } | undefined;
	/** The chat is moving here and the host may not have it yet: wait, do not recover. */
	awaitingMove?: boolean;
	onMoveArrived?: () => void;
	isActive: boolean;
	sessionId: string | null;
	pendingPrompts: UserContent[][];
	/** A cloud create launched this pane's chat, which the box may not have made yet. */
	launching?: boolean;
	/** A cloud launch's first prompt, which the agent got before this pane. */
	launchPrompt?: string;
	onPendingPromptsSent: () => void;
	onLaunchPromptDelivered?: () => void;
	onLaunchMoved?: (sessionId: string) => void;
	onLaunchedInTerminal?: () => void;
	onQueuePrompt: (content: UserContent[]) => void;
	onRestoreQueuedPrompts: (prompts: UserContent[][]) => void;
	onSessionCreated: (sessionId: string, pendingPrompt?: string) => void;
	onModeChange?: (modeId: string) => void;
	onSessionInfo: (info: SessionInfo) => void;
	onOpenFile?: OpenFile;
	onOpenDiff?: OpenDiff;
	onOpenPage?: OpenPage;
	onOpenLink?: OpenLink;
	getOpenFilePaths?: () => ReadonlySet<string>;
	/** Opens the pane header's chat history picker, as `/resume` does. */
	onOpenHistory?: () => void;
	/** Opens a fresh chat with this pane's agent, titled with its label. */
	onNewChat?: (label: string | undefined) => void;
	onSwitchAgent?: (
		target: AgentSwitchTarget & {
			handoff?: { fromSessionId: string; fromLabel: string; toLabel: string };
		},
	) => void;
	onOpenAgentChat?: (target: AgentSwitchTarget) => void;
	onProviderSwitchHandled?: () => void;
	onCancelProviderSwitch?: () => void;
	onProviderSwitched?: (target: {
		presetId: string;
		label: string;
		model: { id: string; label: string } | null;
	}) => void;
	onOpenForkedChat?: (fork: { sessionId: string; terminalId: string }) => void;
	onRewound?: (prompt: string) => void;
	pendingProviderSwitch?: {
		fromSessionId: string;
		fromPresetId: string;
		fromLabel: string;
		toLabel: string;
	} | null;
	modelId?: string;
	effortId?: string;
	modeId?: string;
}) {
	const { t } = useLingui();
	const snapshotWorktree = useChatTurnSnapshotsEnabled();
	const { client, wiring } = useSessionClient(sessionId);
	const forkChatSession = useForkChatSession(workspaceId);
	const hostReady = useSandboxHostReady(workspaceId);
	const storedSnapshot = useStoredChatSnapshot(sessionId);
	const { forkToWorktree, canForkToWorktree } = useForkChat(workspaceId);
	const { hostUrl } = useWorkspaceClient();
	const { activeHostUrl: localHostUrl } = useLocalHostService();
	const hostInfo = useHostServiceInfo(hostUrl);
	const { data: agentConfigs } = useAgentConfigs(hostUrl);
	const modelCatalogs = useAgentModelCatalog(
		hostUrl,
		(agentConfigs ?? []).filter((config) =>
			acpHarnessForPreset(config.presetId),
		),
		"chat",
		workspaceId,
		undefined,
		sessionId && agent ? { id: sessionId, presetId: agent.id } : undefined,
	);
	const agentLabel = agentConfigs?.find(
		(config) => config.presetId === agent?.id,
	)?.label;
	const harness = acpHarnessForPreset(agent?.id);
	const isLocalHost = Boolean(localHostUrl) && hostUrl === localHostUrl;
	const { visiblePresetIds } = useVisibleProviders();
	const fallback = useProviderFallbackStore((state) => state.fallback);
	const setFallback = useProviderFallbackStore((state) => state.setFallback);
	const codexStatus = electronTrpc.codingAgents.status.useQuery(
		{ agent: "codex" },
		{ enabled: isLocalHost && agent?.id === "codex" },
	);
	const availability = resolveProviderAvailability({
		presetId: agent?.id,
		visiblePresetIds,
		...(codexStatus.data ? { localBinary: codexStatus.data } : {}),
		onThisMachine: isLocalHost,
	});
	const [failure, setFailure] = useState<string | null>(null);
	const [resumeArmed, setResumeArmed] = useState(false);
	const [transitioning, setTransitioning] = useState(false);
	const [transitionError, setTransitionError] = useState<string | null>(null);
	const [switchingProvider, setSwitchingProvider] = useState(false);
	const [heldFirstPrompt, setHeldFirstPrompt] = useState<UserContent[] | null>(
		null,
	);
	const [startFailed, setStartFailed] = useState<{
		sessionId: string;
		failure: StartFailure;
	} | null>(null);
	const [switchingAccount, setSwitchingAccount] = useState(false);
	const [transferredFrom, setTransferredFrom] = useState<string | null>(null);
	const {
		replacement,
		hold: holdReplacement,
		release: releaseReplacement,
	} = useReplacementSession((orphan) => {
		void wiring.transport
			.closeSession({ sessionId: orphan })
			.catch(() => undefined);
	});

	const [launchExpired, setLaunchExpired] = useState(false);
	const { stored, checking, checkedAt } = useChatSessionLiveness({
		hostUrl,
		sessionId,
		transport: wiring.transport,
		launching: launching && !launchExpired,
	});
	const queryClient = useQueryClient();
	const electronUtils = electronTrpc.useUtils();
	useEffect(() => {
		if (!isActive || !sessionId) return;
		const markRead = () => {
			void getHostServiceClientByUrl(hostUrl)
				.sessions.markRead.mutate({ workspaceId, sessionId })
				.then(() => {
					if (isLocalHost) {
						void electronUtils.hostServiceCoordinator.activitySummaries.invalidate();
					}
				})
				.catch((error: unknown) => {
					if (
						!(
							error instanceof TRPCClientError &&
							/No procedure/.test(error.message)
						)
					) {
						console.warn("[acp-chat] could not mark chat as read", error);
					}
				});
		};
		markRead();
		window.addEventListener("focus", markRead);
		return () => window.removeEventListener("focus", markRead);
	}, [electronUtils, hostUrl, isActive, isLocalHost, sessionId, workspaceId]);
	const checkSession = useCallback(() => {
		void queryClient.invalidateQueries({
			queryKey: ["acp-chat-session", sessionId],
		});
	}, [queryClient, sessionId]);
	const sessionGone = useSessionGoneHandoff({
		sessionId,
		checking,
		checkedAt,
		recheck: checkSession,
		onQueuePrompt,
	});
	useWorkspaceEvent(
		"chat:sessions-changed",
		workspaceId,
		() => {
			void queryClient.invalidateQueries({
				queryKey: ["acp-chat-session", sessionId],
			});
			void queryClient.invalidateQueries({
				queryKey: ["acp-chat-replacement"],
			});
		},
		sessionId !== null,
	);

	const createKey = `${terminalId}:${agent?.id ?? ""}`;
	useEffect(() => watchChatCreate(createKey), [createKey]);
	const attaching = useRef(false);
	const recoveryInFlight = useRef(false);
	// A switch to another agent remounts this pane; its pending calls must not
	// write the old agent back over the new one.
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const start = useCallback(
		async (
			resumeHarness: string,
			resume?: string,
			replacing = false,
		): Promise<boolean> => {
			attaching.current = true;
			setFailure(null);
			try {
				const savedModeId =
					resume || !agent ? undefined : readSavedChatMode(agent.id);
				const startModeId = resume
					? modeId
					: freshStartMode(modeId, savedModeId);
				const commandId = crypto.randomUUID();
				const createdId = await sharedChatCreate(
					createKey,
					() =>
						createWhenReachable({
							attempt: () =>
								wiring.transport
									.createSession({
										commandId,
										workspaceId,
										harness: resumeHarness,
										terminalId,
										...(modelId ? { modelId } : {}),
										...(effortId ? { effortId } : {}),
										...(startModeId ? { modeId: startModeId } : {}),
										...(resume ? {} : { rememberSelections: true }),
										...(resume
											? {
													resume: {
														harnessSessionId: resume,
														...(replacing && sessionId
															? { replacesSessionId: sessionId }
															: {}),
													},
												}
											: {}),
									})
									.then((created) => created.sessionId),
							isReachableFailure: (error) =>
								error instanceof TRPCClientError && error.data != null,
							shouldContinue: () => isChatCreateWatched(createKey),
						}),
					(orphan) => {
						void wiring.transport
							.closeSession({ sessionId: orphan })
							.catch(() => undefined);
					},
				);
				if (
					agent &&
					savedModeId &&
					startModeId === savedModeId &&
					hostRemembersChatSelections(hostInfo.data?.version)
				) {
					forgetSavedChatMode(agent.id);
				}
				if (!mounted.current) return false;
				if (replacing) holdReplacement(createdId);
				else onSessionCreated(createdId);
				return true;
			} catch (error) {
				attaching.current = false;
				if (replacing) recoveryInFlight.current = false;
				setFailure(error instanceof Error ? error.message : String(error));
				return false;
			}
		},
		[
			createKey,
			wiring.transport,
			workspaceId,
			terminalId,
			onSessionCreated,
			holdReplacement,
			modelId,
			effortId,
			modeId,
			agent,
			sessionId,
			hostInfo.data?.version,
		],
	);

	// A pane adopted in the background never saw the stream report the agent
	// session, so recovery takes it from the host's row instead.
	const agentSessionId =
		agent?.sessionId ?? stored?.session?.harnessSessionId ?? undefined;
	// Resuming when there is a session to resume, and a plain new one when the
	// pane was opened straight onto the chat and no agent has run yet.
	useEffect(() => {
		if (
			sessionId ||
			attaching.current ||
			!harness ||
			availability.unavailable ||
			availability.checking
		)
			return;
		void start(harness, agentSessionId);
	}, [
		sessionId,
		harness,
		agentSessionId,
		start,
		availability.unavailable,
		availability.checking,
	]);

	// The agent copies the session whole — `session/fork` takes no truncation
	// point — so where it was clicked from makes no difference to the branch.
	const forkHere = useCallback(() => {
		if (!sessionId) return;
		void forkChatSession(sessionId).then((forked) => {
			if (!forked) return;
			if (!mounted.current || !onOpenForkedChat) {
				void wiring.transport
					.closeSession({ sessionId: forked.sessionId })
					.catch(() => undefined);
				return;
			}
			onOpenForkedChat(forked);
		});
	}, [forkChatSession, wiring.transport, sessionId, onOpenForkedChat]);

	// A worktree of its own cannot resume this session — the agent keys its
	// sessions to a project directory — so that branch is a fresh chat handed
	// the conversation. Both live under one control because the user is
	// choosing where the work continues, not which mechanism carries it.
	const fork = useCallback(
		(target: ChatForkTarget, transcript: string) => {
			if (target === "workspace") {
				forkHere();
				return;
			}
			if (!agent) return;
			void forkToWorktree({
				agentId: agent.id,
				agentLabel: agentLabel ?? agent.id,
				transcript,
			});
		},
		[forkHere, forkToWorktree, agent, agentLabel],
	);

	const presetLabel =
		agentLabel ??
		agentConfigs?.find((config) => config.presetId === agent?.id)?.label;
	const newChat = useMemo(
		() => (onNewChat ? () => onNewChat(presetLabel) : undefined),
		[onNewChat, presetLabel],
	);

	const startFresh = useCallback(() => {
		if (!harness) return;
		attaching.current = false;
		void start(harness);
	}, [harness, start]);

	const startNewChat = useCallback(async () => {
		if (!harness) return false;
		const previous = sessionId;
		attaching.current = false;
		const started = await start(harness);
		if (started && previous) {
			void wiring.transport
				.closeSession({ sessionId: previous })
				.catch((error: unknown) =>
					console.warn("[acp-chat] could not close the earlier chat", error),
				);
		}
		return started;
	}, [harness, sessionId, start, wiring.transport]);

	const configuredChatPresetIds = useMemo(
		() =>
			[
				...new Set((agentConfigs ?? []).map((config) => config.presetId)),
			].filter((presetId) => acpHarnessForPreset(presetId)),
		[agentConfigs],
	);
	const presetIds = useHostChatPresets(configuredChatPresetIds);
	const sessionDead = stored?.session?.status === "dead";
	const sessionStopped =
		stored !== undefined && stored !== null && !stored.live;
	const localSnapshot = useLocalStoredChatSnapshot(
		workspaceId,
		sessionId,
		Boolean(sessionId && (sessionStopped || sessionDead || failure !== null)),
	);
	const replacementAgents = useMemo<AgentChoice[]>(
		() =>
			presetIds.map((presetId) => {
				const config = agentConfigs?.find(
					(entry) => entry.presetId === presetId,
				);
				const catalog = modelCatalogs[config?.id ?? ""];
				return {
					presetId,
					label: config?.label ?? presetId,
					runtimeModels: true,
					loading: catalog?.loading,
					onLoad: catalog?.load,
					models:
						catalog?.models ?? getAgentModelSupport(presetId)?.models ?? [],
				};
			}),
		[presetIds, agentConfigs, modelCatalogs],
	);
	const autoFallbackRef = useRef<string | null>(null);
	const switchToReplacement = useCallback(
		async (replacement: ProviderReplacement, applyToAll: boolean) => {
			const targetHarness = acpHarnessForPreset(replacement.presetId);
			if (!targetHarness || switchingProvider) return;
			if (applyToAll) {
				setFallback({
					presetId: replacement.presetId,
					modelId: replacement.model?.id ?? null,
				});
			}
			if (!sessionId) {
				onSwitchAgent?.({
					presetId: replacement.presetId,
					label: replacement.label,
					model: replacement.model,
					modeId: undefined,
					handoffPrompt: null,
				});
				return;
			}
			setSwitchingProvider(true);
			setTransitionError(null);
			try {
				const fromLabel = agentLabel ?? agent?.id ?? harness ?? "Agent";
				const snapshot = storedSnapshot ?? localSnapshot;
				const transcript = snapshot
					? buildChatHandoffTranscript(
							deriveTimeline(snapshot),
							snapshot,
							fromLabel,
						)
					: "";
				const context = transcript.trim()
					? buildChatSessionHandoffPrompt({
							transcript,
							sourceAgentLabel: fromLabel,
						})
					: undefined;
				const toLabel = replacement.label;
				const notice = t({
					message: `Provider changed: ${fromLabel} → ${toLabel}`,
				});
				await wiring.transport.transitionSession({
					commandId: crypto.randomUUID(),
					workspaceId,
					sessionId,
					harness: targetHarness,
					kind: "provider_switch",
					notice,
					...(context ? { context } : {}),
					...(replacement.model ? { modelId: replacement.model.id } : {}),
				});
				for (const content of pendingPrompts) {
					await wiring.transport.prompt({
						commandId: crypto.randomUUID(),
						sessionId,
						clientId: crypto.randomUUID(),
						content,
					});
				}
				if (pendingPrompts.length > 0) onPendingPromptsSent();
				onProviderSwitched?.(replacement);
				checkSession();
				void electronQueryClient.invalidateQueries({
					queryKey: ["project-sessions"],
				});
			} catch (error) {
				if (mounted.current) {
					setTransitionError(
						errorMessage(error, t({ message: "Unknown error" })),
					);
				}
			} finally {
				if (mounted.current) setSwitchingProvider(false);
			}
		},
		[
			agent?.id,
			agentLabel,
			checkSession,
			harness,
			localSnapshot,
			onPendingPromptsSent,
			onProviderSwitched,
			onSwitchAgent,
			pendingPrompts,
			sessionId,
			setFallback,
			storedSnapshot,
			switchingProvider,
			t,
			wiring.transport,
			workspaceId,
		],
	);
	useEffect(() => {
		if (
			!availability.unavailable ||
			!fallback ||
			!sessionId ||
			fallback.presetId === agent?.id ||
			autoFallbackRef.current === sessionId
		)
			return;
		const target = replacementAgents.find(
			(choice) => choice.presetId === fallback.presetId,
		);
		if (!target) return;
		autoFallbackRef.current = sessionId;
		void switchToReplacement(
			{
				presetId: target.presetId,
				label: target.label,
				model: fallback.modelId
					? { id: fallback.modelId, label: fallback.modelId }
					: null,
			},
			false,
		);
	}, [
		agent?.id,
		availability.unavailable,
		fallback,
		replacementAgents,
		sessionId,
		switchToReplacement,
	]);
	const agentSwitch = useMemo(() => {
		if (!agent || !onSwitchAgent) return undefined;
		if (!presetIds.includes(agent.id)) return undefined;
		return {
			currentPresetId: agent.id,
			agents: presetIds.map((presetId) => {
				const config = agentConfigs?.find(
					(entry) => entry.presetId === presetId,
				);
				const catalog = modelCatalogs[config?.id ?? ""];
				return {
					presetId,
					runtimeModels: true,
					loading: catalog?.loading,
					onLoad: catalog?.load,
					catalogKey: catalog?.key,
					defaultModelLabel: catalog?.defaultModel?.label,
					label: config?.label ?? presetId,
					models:
						catalog?.models ?? getAgentModelSupport(presetId)?.models ?? [],
				};
			}),
			onSwitch: async (
				presetId: string,
				nextModel: { id: string; label: string } | null,
				transcript: string,
				currentModeId: string | undefined,
			) => {
				const label =
					agentConfigs?.find((config) => config.presetId === presetId)?.label ??
					presetId;
				const currentLabel =
					agentConfigs?.find((config) => config.presetId === agent.id)?.label ??
					agent.id;
				const target: AgentSwitchTarget & {
					handoff?: {
						fromSessionId: string;
						fromLabel: string;
						toLabel: string;
					};
				} = {
					presetId,
					label,
					model: nextModel,
					// Never more access than the chat being left.
					modeId: isUnrestrictedMode(currentModeId)
						? undefined
						: AGENT_DEFAULT_MODE,
					handoffPrompt: transcript.trim()
						? buildChatSessionHandoffPrompt({
								transcript,
								sourceAgentLabel: currentLabel,
							})
						: null,
					...(sessionId
						? {
								handoff: {
									fromSessionId: sessionId,
									fromLabel: currentLabel,
									toLabel: label,
								},
							}
						: {}),
				};
				if (sessionId) {
					target.handoff = {
						fromSessionId: sessionId,
						fromLabel: currentLabel,
						toLabel: label,
					};
				}
				onSwitchAgent(target);
			},
		};
	}, [presetIds, agent, agentConfigs, modelCatalogs, onSwitchAgent, sessionId]);

	// A stopped or dead chat has not lost anything: the agent session it was
	// bound to can be loaded again. Dead means the agent exited or failed to
	// start, and a later attempt may get past either. Reopening a pane should
	// just work, so do it.
	const bindings = useTerminalAgentBindings(workspaceId);
	const binding = bindings.get(terminalId);
	const sessionAccount =
		binding?.chatSessionId === sessionId ? binding.account : undefined;
	const terminalSessions = useWorkspaceTerminalSessions(workspaceId, {
		enabled: launching,
	});
	const launch = useCloudLaunchHold({
		launching,
		stored,
		sessionId,
		binding,
		terminalListed: !!terminalSessions.data?.sessions.some(
			(session) => session.terminalId === terminalId,
		),
		recheck: checkSession,
		onLaunchMoved,
		onLaunchedInTerminal,
	});
	useEffect(() => setLaunchExpired(launch.expired), [launch.expired]);
	const continuedInTerminal =
		agentSessionId !== undefined &&
		[...bindings.values()].some(
			(binding) =>
				binding.agentSessionId === agentSessionId &&
				!binding.chatSessionId &&
				binding.endedAt === undefined,
		);
	// This host may still hold an older copy of the chat, so only the move
	// reaching `ready` means it arrived.
	const waitingForMove = awaitingMove === true;
	const moveArrived = useCallback(() => {
		checkSession();
		onMoveArrived?.();
	}, [checkSession, onMoveArrived]);
	// A chat whose agent never ran has nothing to resume, so the next session
	// is sent what the user asked this one. Once: the prompts then wait in the pane.
	const carriedFrom = useRef(new Set<string>());
	const waiting = useRef(pendingPrompts);
	waiting.current = pendingPrompts;
	const carryUnsentPrompts = useCallback(
		async (from: string, prompts?: UserContent[][]) => {
			if (agentSessionId || carriedFrom.current.has(from)) return;
			carriedFrom.current.add(from);
			const unsent =
				prompts ??
				(await loadUnsentPrompts(wiring.transport, from).catch(() => []));
			// A pane opened again carries them again; the earlier copies still wait.
			const queued = new Set(waiting.current.map((p) => JSON.stringify(p)));
			const fresh = unsent.filter((p) => !queued.has(JSON.stringify(p)));
			if (fresh.length > 0 && mounted.current) onRestoreQueuedPrompts(fresh);
		},
		[agentSessionId, wiring.transport, onRestoreQueuedPrompts],
	);
	const recover = useCallback(() => {
		if (!harness || !sessionId || recoveryInFlight.current) return;
		recoveryInFlight.current = true;
		void wiring.transport
			.closeSession({ sessionId })
			.catch(() => undefined)
			.then(() => carryUnsentPrompts(sessionId))
			.then(() => start(harness, agentSessionId, true));
	}, [
		harness,
		agentSessionId,
		sessionId,
		start,
		wiring.transport,
		carryUnsentPrompts,
	]);
	const startAgain = useCallback(
		async (prompts: UserContent[][]) => {
			if (!harness || !sessionId) return;
			const previous = sessionId;
			await carryUnsentPrompts(previous, prompts);
			setStartFailed(null);
			attaching.current = false;
			const started = await start(harness);
			if (started) {
				void wiring.transport
					.closeSession({ sessionId: previous })
					.catch(() => undefined);
			}
		},
		[harness, sessionId, carryUnsentPrompts, start, wiring.transport],
	);
	const switchAccount = useCallback(
		async (setAccount: () => Promise<unknown>) => {
			if (!harness || !sessionId || recoveryInFlight.current) return;
			recoveryInFlight.current = true;
			setSwitchingAccount(true);
			try {
				const queued = await closeChatForAccountSwitch({
					transport: wiring.transport,
					sessionId,
					setAccount,
				});
				if (!mounted.current) return;
				setTransferredFrom(sessionId);
				onRestoreQueuedPrompts(queued);
				const restarted = await start(harness, agentSessionId, true);
				if (!restarted && mounted.current) setTransferredFrom(null);
			} catch (error) {
				recoveryInFlight.current = false;
				console.error("[acp-chat] account switch failed", error);
				toast.error(t({ message: "Couldn't stop the chat" }));
			} finally {
				if (mounted.current) setSwitchingAccount(false);
			}
		},
		[
			harness,
			sessionId,
			wiring.transport,
			onRestoreQueuedPrompts,
			start,
			agentSessionId,
			t,
		],
	);
	const continueAfterRestart = useRef<string | null>(null);
	useEffect(() => {
		if (continuedInTerminal) continueAfterRestart.current = null;
	}, [continuedInTerminal]);
	const restartAndContinue = useCallback(
		async (prompt: string) => {
			if (!sessionId) return false;
			if (continueAfterRestart.current !== null) return true;
			continueAfterRestart.current = prompt;
			try {
				await wiring.transport.closeSession({ sessionId });
				return true;
			} catch (error) {
				continueAfterRestart.current = null;
				console.warn("[acp-chat] could not restart the agent", error);
				toast.error(t({ message: "Couldn't stop the chat" }));
				return false;
			}
		},
		[sessionId, wiring.transport, t],
	);
	const { data: replacementState } = useQuery({
		enabled: replacement !== null,
		queryKey: ["acp-chat-replacement", replacement],
		queryFn: () =>
			replacement
				? wiring.transport.getSession({ sessionId: replacement })
				: Promise.resolve(null),
		refetchInterval: 500,
		refetchIntervalInBackground: true,
	});
	const warmed = useRef<{ sessionId: string; done: Promise<void> } | null>(
		null,
	);
	useEffect(() => {
		if (!replacement) return;
		const commit = () => {
			recoveryInFlight.current = false;
			const prompt = continueAfterRestart.current ?? undefined;
			continueAfterRestart.current = null;
			if (sessionId) carryReaderPosition(sessionId, replacement);
			onSessionCreated(replacement, prompt);
			releaseReplacement();
		};
		const status = replacementState?.session?.status;
		if (status === "dead") {
			recoveryInFlight.current = false;
			continueAfterRestart.current = null;
			releaseReplacement();
			setFailure(
				replacementState?.lastError ??
					t({ message: "The agent stopped while resuming the conversation." }),
			);
			return;
		}
		if (replacementState?.live && status !== "starting") {
			if (warmed.current?.sessionId !== replacement) {
				warmed.current = {
					sessionId: replacement,
					done: warmTranscript(replacement, wiring).catch(() => undefined),
				};
			}
			let current = true;
			void warmed.current.done.then(() => {
				if (current) commit();
			});
			return () => {
				current = false;
			};
		}
		const timer = setTimeout(commit, REPLACEMENT_TIMEOUT_MS);
		return () => clearTimeout(timer);
	}, [
		replacement,
		replacementState,
		sessionId,
		wiring,
		onSessionCreated,
		releaseReplacement,
		t,
	]);
	const recovering = switchingAccount || replacement !== null || transitioning;
	const retryRecovery = useCallback(() => {
		setFailure(null);
		if (
			localHostUrl &&
			sessionId &&
			(agentSessionId || stored?.session?.harnessSessionId)
		) {
			recoveryInFlight.current = true;
			void getHostServiceClientByUrl(localHostUrl)
				.sessions.resume.mutate({ workspaceId, sessionId })
				.then(() => {
					if (!mounted.current) return;
					recoveryInFlight.current = false;
					checkSession();
					void queryClient.invalidateQueries({
						queryKey: ["project-sessions"],
					});
					void queryClient.invalidateQueries({
						queryKey: ["chat-session-title"],
					});
				})
				.catch((error: unknown) => {
					if (!mounted.current) return;
					recoveryInFlight.current = false;
					setFailure(error instanceof Error ? error.message : String(error));
				});
			return;
		}
		recover();
	}, [
		localHostUrl,
		sessionId,
		agentSessionId,
		stored?.session?.harnessSessionId,
		workspaceId,
		checkSession,
		queryClient,
		recover,
	]);

	const previousSessionId = useRef(sessionId);
	if (previousSessionId.current !== sessionId) {
		previousSessionId.current = sessionId;
		if (resumeArmed) setResumeArmed(false);
		if (transitionError) setTransitionError(null);
		if (heldFirstPrompt) setHeldFirstPrompt(null);
	}

	const sendAfterTransition = useCallback(
		async (content: UserContent[]) => {
			if (!sessionId || !harness || transitioning) return;
			setTransitioning(true);
			setTransitionError(null);
			setHeldFirstPrompt(content);
			try {
				const fromLabel =
					pendingProviderSwitch?.fromLabel ??
					agentLabel ??
					agent?.id ??
					harness;
				const toLabel =
					pendingProviderSwitch?.toLabel ?? agentLabel ?? agent?.id ?? harness;
				const snapshot = storedSnapshot ?? localSnapshot;
				const transcript = snapshot
					? buildChatHandoffTranscript(
							deriveTimeline(snapshot),
							snapshot,
							fromLabel,
						)
					: "";
				const hasNativeHarnessSession = Boolean(
					stored?.session?.harnessSessionId &&
						stored.session.harness === harness,
				);
				const context =
					transcript.trim() &&
					(pendingProviderSwitch || !hasNativeHarnessSession)
						? buildChatSessionHandoffPrompt({
								transcript,
								sourceAgentLabel: fromLabel,
							})
						: undefined;
				const notice = pendingProviderSwitch
					? t({
							message: `Provider changed: ${fromLabel} → ${toLabel}`,
						})
					: t({
							message: `Session resumed (${fromLabel} → ${toLabel})`,
						});
				await wiring.transport.transitionSession({
					commandId: crypto.randomUUID(),
					workspaceId,
					sessionId,
					harness,
					kind: pendingProviderSwitch ? "provider_switch" : "resume",
					notice,
					...(context ? { context } : {}),
					...(modelId ? { modelId } : {}),
					...(effortId ? { effortId } : {}),
					...(modeId ? { modeId } : {}),
				});
				await wiring.transport.prompt({
					commandId: crypto.randomUUID(),
					sessionId,
					clientId: crypto.randomUUID(),
					content,
				});
				onProviderSwitchHandled?.();
				setResumeArmed(false);
				setHeldFirstPrompt(null);
				checkSession();
				void electronQueryClient.invalidateQueries({
					queryKey: ["project-sessions"],
				});
			} catch (error) {
				if (!mounted.current) return;
				setTransitionError(
					errorMessage(error, t({ message: "Unknown error" })),
				);
			} finally {
				if (mounted.current) setTransitioning(false);
			}
		},
		[
			sessionId,
			harness,
			transitioning,
			pendingProviderSwitch,
			agentLabel,
			agent?.id,
			stored?.session?.harnessSessionId,
			stored?.session?.harness,
			storedSnapshot,
			localSnapshot,
			wiring.transport,
			workspaceId,
			modelId,
			effortId,
			modeId,
			onProviderSwitchHandled,
			checkSession,
			t,
		],
	);

	const transitionBanner =
		pendingProviderSwitch || resumeArmed ? (
			<div className="mx-auto mb-2 flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
				<span className="min-w-0">
					{transitionError ? (
						<span className="text-destructive">{transitionError}</span>
					) : pendingProviderSwitch ? (
						<Trans>
							The next message will continue this chat in{" "}
							{pendingProviderSwitch.toLabel}.
						</Trans>
					) : (
						<Trans>
							The chat will resume when you send your first message.
						</Trans>
					)}
				</span>
				{agentSwitch && agentSwitch.agents.length > 1 && (
					<label className="ml-auto flex shrink-0 items-center gap-2">
						<span className="sr-only">
							<Trans>Switch provider</Trans>
						</span>
						<select
							className="max-w-40 cursor-pointer rounded-md border bg-background px-2 py-1 text-sm disabled:cursor-default"
							disabled={transitioning}
							value={agentSwitch.currentPresetId}
							onChange={(event) => {
								const preset = event.currentTarget.value;
								if (preset === agentSwitch.currentPresetId) return;
								setTransitionError(null);
								void agentSwitch.onSwitch(preset, null, "", modeId);
							}}
						>
							{agentSwitch.agents.map((item) => (
								<option key={item.presetId} value={item.presetId}>
									{item.label}
								</option>
							))}
						</select>
					</label>
				)}
				<Button
					disabled={transitioning}
					onClick={() => {
						if (pendingProviderSwitch) onCancelProviderSwitch?.();
						setResumeArmed(false);
						setTransitionError(null);
					}}
					size="xs"
					variant="ghost"
				>
					<Trans>Cancel</Trans>
				</Button>
			</div>
		) : null;

	const onStartFailed = useCallback(
		(failure: StartFailure | null) => {
			if (!sessionId || !mounted.current) return;
			setStartFailed((current) =>
				failure
					? { sessionId, failure }
					: current?.sessionId === sessionId
						? null
						: current,
			);
		},
		[sessionId],
	);

	const liveStartFailure =
		startFailed?.sessionId === sessionId ? startFailed.failure : null;
	const chatFailure = chatStartFailure({
		canChat: Boolean(harness),
		sessionId,
		hasClient: Boolean(client),
		recovering,
		liveStartFailure,
		sessionDead,
		sessionStopped,
		createFailure: failure,
		storedError: stored?.lastError,
		stored,
	});
	const covered =
		launching && (!stored?.session || (!!launchPrompt && chatFailure === null));
	useEffect(() => {
		if (launching && !covered) onLaunchPromptDelivered?.();
	}, [launching, covered, onLaunchPromptDelivered]);
	// A chat the user carried on in a terminal is not waiting for an install.
	const installFailure =
		chatFailure?.path === "stopped" && continuedInTerminal ? null : chatFailure;
	const installable = isCodingAgentId(agent?.id) ? agent.id : null;
	const onThisMachine = Boolean(localHostUrl) && hostUrl === localHostUrl;
	const agentStatus = electronTrpc.codingAgents.status.useQuery(
		{ agent: installable ?? "claude" },
		{
			enabled: installFailure !== null && installable !== null && onThisMachine,
		},
	);
	const missingNow = missingCodingAgent({
		agentId: agent?.id,
		failed: installFailure !== null,
		usable: agentStatus.data?.usable,
		hostUrl,
		localHostUrl,
	});
	// The card stays once shown, so an install from Settings turns it into Try again.
	const failureKey = sessionId ?? terminalId;
	const [missingIn, setMissingIn] = useState<string | null>(null);
	useEffect(() => {
		if (missingNow) setMissingIn(failureKey);
	}, [missingNow, failureKey]);
	const missingAgent =
		installFailure && (missingNow || missingIn === failureKey)
			? (missingNow ?? installable)
			: null;
	const installRunning = useAgentInstallRunning(installable ?? "claude", {
		enabled: missingAgent !== null,
	});
	const lookingUpAgent =
		installFailure !== null &&
		installable !== null &&
		onThisMachine &&
		agentStatus.isPending;
	const { data: stoppedPrompts } = useQuery({
		enabled:
			missingAgent !== null &&
			installFailure?.path === "stopped" &&
			sessionId !== null &&
			!agentSessionId,
		queryKey: ["acp-chat-unsent-prompts", sessionId],
		queryFn: () => loadUnsentPrompts(wiring.transport, sessionId as string),
	});

	const draftKey = chatDraftKey(draftId ?? terminalId);

	const editMessage = useCallback(
		async (request: ChatEditRequest) => {
			if (!sessionId || !onRewound) return;
			const handoffPrompt = request.transcript.trim()
				? buildChatRewindPrompt({
						transcript: request.transcript,
						...(agentLabel ? { sourceAgentLabel: agentLabel } : {}),
					})
				: null;
			let rewound: { sessionId: string } | null;
			try {
				rewound = await wiring.transport.rewindSession({
					commandId: crypto.randomUUID(),
					sessionId,
					itemId: request.itemId,
					workspaceId,
					prompt: request.messageText,
					...(handoffPrompt ? { handoffPrompt } : {}),
					...(modelId ? { modelId } : {}),
					...(effortId ? { effortId } : {}),
					...(modeId ? { modeId } : {}),
					...(snapshotWorktree ? { snapshotWorktree: true } : {}),
				});
			} catch (error) {
				// A host from before rewindSession: fall back to a fresh session
				// that is handed the conversation in plain view.
				if (
					!(
						error instanceof TRPCClientError &&
						/No procedure/.test(error.message)
					)
				) {
					console.error("[acp-chat] edit failed", error);
					toast.error(t({ message: "Couldn't edit the message" }), {
						description: errorMessage(error, t({ message: "Unknown error" })),
					});
					return;
				}
				rewound = null;
			}
			if (!mounted.current) return;
			if (rewound) {
				onSessionCreated(rewound.sessionId);
			} else {
				attaching.current = false;
				onRewound(
					handoffPrompt
						? `${handoffPrompt}\n\n${request.messageText}`
						: request.messageText,
				);
			}
			void wiring.transport
				.closeSession({ sessionId })
				.catch((error: unknown) =>
					console.warn("[acp-chat] could not close the edited chat", error),
				);
		},
		[
			sessionId,
			onRewound,
			onSessionCreated,
			wiring.transport,
			workspaceId,
			t,
			agentLabel,
			modelId,
			effortId,
			modeId,
			snapshotWorktree,
		],
	);
	const onEditMessage = useCallback(
		(request: ChatEditRequest) => void editMessage(request),
		[editMessage],
	);

	const launched = useMemo(
		() =>
			launchPrompt
				? [{ type: "text" as const, text: launchPrompt }]
				: undefined,
		[launchPrompt],
	);
	const draft = () => (
		<DraftChat
			draftKey={draftKey}
			getOpenFilePaths={getOpenFilePaths}
			isActive={isActive}
			launched={launched}
			onOpenHistory={onOpenHistory}
			onQueue={onQueuePrompt}
			queued={pendingPrompts}
			workspaceId={workspaceId}
		/>
	);

	if (waitingForMove && sessionId) {
		return (
			<MoveProgress
				chatSessionId={sessionId}
				workspaceId={workspaceId}
				sessionLive={stored?.live === true}
				onCheckSession={checkSession}
				onArrived={moveArrived}
			/>
		);
	}

	if (availability.unavailable && !stored?.live) {
		const historySnapshot = storedSnapshot ?? localSnapshot;
		return (
			<DraftChat
				draftKey={draftKey}
				composerHidden
				getOpenFilePaths={getOpenFilePaths}
				isActive={isActive}
				onOpenHistory={onOpenHistory}
				onQueue={onQueuePrompt}
				queued={pendingPrompts}
				transcript={
					<div className="flex min-h-0 flex-1 flex-col">
						{sessionId && hasMeaningfulChatHistory(historySnapshot) ? (
							<StoredChatTranscript
								chatId={sessionId}
								pending={pendingPrompts}
								snapshot={historySnapshot}
							/>
						) : null}
						<UnavailableProviderCard
							agentLabel={agentLabel ?? agent?.id ?? t({ message: "Agent" })}
							applying={switchingProvider}
							agents={replacementAgents}
							currentPresetId={agent?.id}
							error={transitionError}
							onConfirm={(replacement, applyToAll) =>
								void switchToReplacement(replacement, applyToAll)
							}
							reason={availability.reason ?? "missing"}
						/>
					</div>
				}
				workspaceId={workspaceId}
			/>
		);
	}

	if (installFailure && (missingAgent || lookingUpAgent)) {
		const carried =
			installFailure.path === "live"
				? installFailure.failure.prompts
				: installFailure.path === "stopped"
					? (stoppedPrompts ?? [])
					: [];
		const queued = new Set(pendingPrompts.map((p) => JSON.stringify(p)));
		const shownPrompts = [
			...carried.filter((p) => !queued.has(JSON.stringify(p))),
			...pendingPrompts,
		];
		const retry =
			installFailure.path === "live"
				? () => void startAgain(installFailure.failure.prompts)
				: installFailure.path === "stopped"
					? retryRecovery
					: startFresh;
		return (
			<DraftChat
				draftKey={draftKey}
				getOpenFilePaths={getOpenFilePaths}
				isActive={isActive}
				onOpenHistory={onOpenHistory}
				onQueue={onQueuePrompt}
				queued={pendingPrompts}
				transcript={
					<div className="flex min-h-0 flex-1 flex-col">
						<PendingPromptsView prompts={shownPrompts} />
						{missingAgent && (
							<AgentMissingCard
								agent={missingAgent}
								detail={installFailure.detail}
								installed={agentStatus.data?.usable === true}
								installRunning={installRunning}
								outdated={
									agentStatus.data?.installed && agentStatus.data.version
										? {
												version: agentStatus.data.version,
												minVersion: agentStatus.data.minVersion,
												ownInstall: agentStatus.data.source === "path",
											}
										: undefined
								}
								otherAgents={(agentSwitch?.agents ?? []).filter(
									(other) => other.presetId !== agent?.id,
								)}
								onUseAgent={(presetId) =>
									onSwitchAgent?.({
										presetId,
										label:
											agentSwitch?.agents.find(
												(other) => other.presetId === presetId,
											)?.label ?? presetId,
										model: null,
										modeId: undefined,
										handoffPrompt: null,
									})
								}
								onRetry={retry}
							/>
						)}
					</div>
				}
				workspaceId={workspaceId}
			/>
		);
	}

	if (launch.expired && harness) {
		return <AcpRecovery onStartNew={startFresh} reason="no-transcript" />;
	}

	// Covers the session until it reports the launch's first turn; kept at one
	// position in both returns below so neither view remounts on the swap.
	const launchCover = covered && (
		<div className="absolute inset-0 flex bg-background">
			<DraftChat
				draftKey={draftKey}
				getOpenFilePaths={getOpenFilePaths}
				isActive={isActive}
				launched={launched}
				onOpenHistory={onOpenHistory}
				onQueue={onQueuePrompt}
				queued={pendingPrompts}
				status={<CloudLaunchStatus workspaceId={workspaceId} />}
				workspaceId={workspaceId}
			/>
		</div>
	);
	if (launching && !stored?.session) {
		return (
			<>
				{null}
				{launchCover}
			</>
		);
	}

	const lost = failure !== null && stored === null;
	if (
		harness &&
		sessionId &&
		(sessionDead || sessionStopped || lost) &&
		!recovering
	) {
		const historySnapshot = storedSnapshot ?? localSnapshot;
		const waitingForFirstMessage = Boolean(
			(resumeArmed || pendingProviderSwitch) && !transitioning,
		);
		const startConversation = () => {
			setResumeArmed(true);
		};
		const retryHistory = () => {
			setFailure(null);
			void queryClient.invalidateQueries({
				queryKey: [
					"local-stored-chat-snapshot",
					localHostUrl,
					workspaceId,
					sessionId,
				],
			});
			void queryClient.invalidateQueries({
				queryKey: ["stored-chat-snapshot", sessionId],
			});
		};
		return (
			<DraftChat
				draftKey={draftKey}
				composerHidden={!waitingForFirstMessage}
				footer={
					waitingForFirstMessage ? undefined : (
						<StoppedChatBanner
							kind={stoppedBannerKind({
								continuedInTerminal,
								closedByUser: stored?.session?.closedByUser,
							})}
							detail={failure ?? stored?.lastError}
							hasHistory={hasMeaningfulChatHistory(historySnapshot)}
							onNewChat={startFresh}
							onResume={startConversation}
						/>
					)
				}
				getOpenFilePaths={getOpenFilePaths}
				isActive={isActive}
				notice={transitionBanner}
				onOpenHistory={onOpenHistory}
				onQueue={
					waitingForFirstMessage
						? (content) => void sendAfterTransition(content)
						: onQueuePrompt
				}
				placeholder={
					pendingProviderSwitch
						? t({
								message: `Write a message to continue in ${pendingProviderSwitch.toLabel}…`,
							})
						: t({ message: "Write a message to resume this chat…" })
				}
				queued={heldFirstPrompt ? [heldFirstPrompt] : []}
				status={
					transitioning ? (
						<div className="px-4 py-2 text-xs text-muted-foreground">
							<Trans>Resuming the agent…</Trans>
						</div>
					) : undefined
				}
				transcript={
					<ChatHistoryState
						chatId={sessionId}
						lost={lost}
						onNewChat={startFresh}
						onRetry={retryHistory}
						onStart={
							waitingForFirstMessage || transitioning
								? undefined
								: startConversation
						}
						pending={heldFirstPrompt ? [heldFirstPrompt] : []}
						snapshot={historySnapshot}
					/>
				}
				workspaceId={workspaceId}
			/>
		);
	}

	if (!client || !sessionId) {
		if (failure && harness) {
			return (
				<AcpRecovery
					detail={failure}
					onStartNew={startFresh}
					reason="no-transcript"
				/>
			);
		}
		if (!harness) {
			return (
				<div className="flex h-full w-full items-center justify-center p-4 text-center text-muted-foreground text-xs">
					<Trans>This agent can't be opened as a chat.</Trans>
				</div>
			);
		}
		if (storedSnapshot === undefined) return null;
		if (storedSnapshot && sessionId) {
			return (
				<DraftChat
					draftKey={draftKey}
					getOpenFilePaths={getOpenFilePaths}
					isActive={isActive}
					onOpenHistory={onOpenHistory}
					onQueue={onQueuePrompt}
					queued={pendingPrompts}
					transcript={
						<StoredChatTranscript
							chatId={sessionId}
							pending={pendingPrompts}
							snapshot={storedSnapshot}
						/>
					}
					workspaceId={workspaceId}
				/>
			);
		}
		return draft();
	}

	return (
		<>
			<SessionView
				chatKey={terminalId}
				hostReady={hostReady}
				presetId={agent?.id}
				client={client}
				draftKey={draftKey}
				{...(recovering ||
				checking ||
				covered ||
				sessionGone.holding ||
				pendingProviderSwitch ||
				transferredFrom === sessionId
					? {
							held: {
								queued: pendingPrompts,
								onQueue: pendingProviderSwitch
									? (content: UserContent[]) =>
											void sendAfterTransition(content)
									: onQueuePrompt,
								...(launched ? { launched } : {}),
							},
						}
					: {})}
				key={sessionId}
				storedSnapshot={storedSnapshot ?? null}
				onPendingPromptsSent={onPendingPromptsSent}
				onLaunchPromptDelivered={
					launching || launchPrompt ? onLaunchPromptDelivered : undefined
				}
				agentLabel={agentLabel}
				agentSwitch={agentSwitch}
				composerNotice={pendingProviderSwitch ? transitionBanner : undefined}
				composerPlaceholder={
					pendingProviderSwitch
						? t({
								message: `Write a message to continue in ${pendingProviderSwitch.toLabel}…`,
							})
						: undefined
				}
				onModeChange={onModeChange}
				canForkToWorktree={canForkToWorktree}
				isActive={isActive && !covered}
				onFork={fork}
				onEditMessage={onRewound ? onEditMessage : undefined}
				onRestartAndContinue={harness ? restartAndContinue : undefined}
				onSessionGone={sessionGone.onSessionGone}
				onStartNewChat={harness ? startNewChat : undefined}
				onUserPrompt={agent ? () => saveLastChatAgent(agent.id) : undefined}
				onSwitchAccount={switchAccount}
				sessionAccount={sessionAccount}
				openDiff={onOpenDiff}
				openFile={onOpenFile}
				openPage={onOpenPage}
				openLink={onOpenLink}
				getOpenFilePaths={getOpenFilePaths}
				onOpenHistory={onOpenHistory}
				onNewChat={newChat}
				onSessionState={(state) => {
					if (!mounted.current) return;
					onSessionInfo(
						sessionInfoFromState(covered ? null : state, agent?.sessionId),
					);
				}}
				onStartFailed={onStartFailed}
				pendingPrompts={pendingPrompts}
				terminalId={terminalId}
				workspaceId={workspaceId}
			/>
			{launchCover}
		</>
	);
}
