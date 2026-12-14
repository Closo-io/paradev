import { errorMessage } from "@superset/i18n/errors";
import type { WorkspaceStore } from "@superset/panes";
import { useWorkspaceClient, workspaceTrpc } from "@superset/workspace-client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import {
	extractSessionOpenErrorCode,
	reportSessionOpenError,
} from "renderer/routes/_authenticated/components/SessionOpenErrorDialog";
import type { StoreApi } from "zustand/vanilla";
import type { ConsumeSearch, PaneViewerData } from "../../types";
import {
	focusChatSession,
	isChatSessionFocused,
} from "../../utils/focusChatSession";
import {
	focusOrAddTerminalPane,
	focusTerminalPane,
} from "../../utils/focusTerminalPane";
import { useChatWiring } from "../usePaneRegistry/components/ChatSession/hooks/useSessionClient";
import { chatSessionTarget } from "./chatSessionTarget";

interface UseConsumeAutomationRunLinkArgs {
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	linkedStores?: readonly StoreApi<WorkspaceStore<PaneViewerData>>[];
	isLayoutReady: boolean;
	workspaceId: string;
	sessionId: string | undefined;
	terminalId: string | undefined;
	focusRequestId: string | undefined;
	consumeSearch: ConsumeSearch;
}

export function useConsumeAutomationRunLink({
	store,
	linkedStores,
	isLayoutReady,
	workspaceId,
	sessionId,
	terminalId,
	focusRequestId,
	consumeSearch,
}: UseConsumeAutomationRunLinkArgs): void {
	const consumedRef = useRef<Set<string>>(new Set());
	const { hostUrl } = useWorkspaceClient();
	const { transport } = useChatWiring();
	const chatQuery = useQuery({
		queryKey: [
			"chat-v3",
			hostUrl,
			"runLink",
			workspaceId,
			sessionId,
			focusRequestId,
		],
		queryFn: async () => {
			if (!sessionId) return { target: null, failure: null };
			const result = await transport.getSession({ sessionId });
			if (!result.session) {
				return {
					target: null,
					failure: {
						code: "SESSION_NOT_FOUND",
						message: `Chat session ${sessionId} was not found on this host.`,
					},
				};
			}
			if (result.session.scopeId !== workspaceId) {
				return {
					target: null,
					failure: {
						code: "WRONG_WORKSPACE",
						message: `Chat session ${sessionId} belongs to another workspace.`,
					},
				};
			}
			const sessions = result.live
				? await transport.listSessions({ workspaceId, limit: 200 })
				: [];
			const target = chatSessionTarget({
				result,
				sessions,
				sessionId,
				workspaceId,
			});
			return {
				target,
				failure: target
					? null
					: {
							code: "UNSUPPORTED_SESSION_TYPE",
							message: `Chat session ${sessionId} is not an ACP chat session.`,
						},
			};
		},
		enabled: !!sessionId && isLayoutReady,
		refetchOnWindowFocus: false,
		retry: false,
	});
	useEffect(() => {
		if (!sessionId || !isLayoutReady) return;
		if (chatQuery.isFetching || (!chatQuery.isSuccess && !chatQuery.isError))
			return;
		const key = `${workspaceId}:${getAutomationRunLinkConsumeKey({
			type: "chat",
			id: sessionId,
			focusRequestId,
		})}`;
		if (consumedRef.current.has(key)) return;
		consumedRef.current.add(key);
		consumeSearch(["sessionId", "terminalId"]);
		if (chatQuery.isError) {
			reportSessionOpenError({
				code: extractSessionOpenErrorCode(
					chatQuery.error,
					"SESSION_LOAD_FAILED",
				),
				message: errorMessage(chatQuery.error),
				sessionId,
				workspaceId,
				retry: () => {
					consumedRef.current.delete(key);
					void chatQuery.refetch();
				},
			});
			return;
		}
		const target = chatQuery.data?.target;
		if (!target) {
			const failure = chatQuery.data?.failure;
			reportSessionOpenError({
				code: failure?.code ?? "SESSION_NOT_FOUND",
				message:
					failure?.message ?? `Chat session ${sessionId} could not be opened.`,
				sessionId,
				workspaceId,
				retry: () => {
					consumedRef.current.delete(key);
					void chatQuery.refetch();
				},
			});
			return;
		}
		focusChatSession({ store, linkedStores, session: target });
		if (isChatSessionFocused({ store, linkedStores, sessionId })) return;
		void (async () => {
			try {
				await getHostServiceClientByUrl(hostUrl).panes.newTab.mutate({
					workspaceId,
					sessionId,
					focus: true,
				});
			} catch {
				// Verification below reports a structured error if focus still failed.
			}
			if (!isChatSessionFocused({ store, linkedStores, sessionId })) {
				reportSessionOpenError({
					code: "FOCUS_FAILED",
					message: `Chat session ${sessionId} could not be focused in this workspace.`,
					sessionId,
					workspaceId,
				});
			}
		})();
	}, [
		sessionId,
		isLayoutReady,
		chatQuery.isSuccess,
		chatQuery.isError,
		chatQuery.isFetching,
		chatQuery.data,
		chatQuery.refetch,
		chatQuery.error,
		hostUrl,
		workspaceId,
		focusRequestId,
		consumeSearch,
		store,
		linkedStores,
	]);
	const terminalSessionsQuery = useWorkspaceTerminalSessions(workspaceId, {
		enabled: terminalId != null && !sessionId,
		refetchOnWindowFocus: false,
	});
	const linkedTerminalIsLive =
		terminalId != null &&
		terminalSessionsQuery.isSuccess &&
		terminalSessionBelongsToWorkspace({
			sessions: terminalSessionsQuery.data.sessions,
			terminalId,
			workspaceId,
		});
	// Only a dead link is worth a successor lookup — the live case is the
	// common one and needs nothing more than the session list.
	const successorQuery = workspaceTrpc.terminalAgents.resumedSuccessor.useQuery(
		{ workspaceId, terminalId: terminalId ?? "" },
		{
			enabled:
				terminalId != null &&
				!sessionId &&
				terminalSessionsQuery.isSuccess &&
				!linkedTerminalIsLive,
			refetchOnWindowFocus: false,
		},
	);
	// undefined = still resolving; null = nothing to open.
	const targetTerminalId = linkedTerminalIsLive
		? terminalId
		: successorQuery.isSuccess
			? (successorQuery.data?.terminalId ?? null)
			: undefined;
	useEffect(() => {
		if (
			sessionId ||
			!isLayoutReady ||
			!terminalId ||
			targetTerminalId === undefined
		)
			return;
		const key = getAutomationRunLinkConsumeKey({
			type: "terminal",
			id: terminalId,
			focusRequestId,
		});
		if (consumedRef.current.has(key)) return;
		consumedRef.current.add(key);
		consumeSearch(["terminalId"]);
		if (targetTerminalId === null) {
			if (focusTerminalPane(store, terminalId)) return;
			console.warn(
				"[automation-run-link] Ignoring terminal link: not in this workspace and not resumed elsewhere",
				{ terminalId, workspaceId },
			);
			reportSessionOpenError({
				code: "TERMINAL_NOT_FOUND",
				message:
					"This terminal is no longer running in this workspace and has no resumed successor.",
				terminalId,
				workspaceId,
			});
			return;
		}
		focusOrAddTerminalPane(store, targetTerminalId);
	}, [
		store,
		sessionId,
		isLayoutReady,
		terminalId,
		focusRequestId,
		targetTerminalId,
		workspaceId,
		consumeSearch,
	]);
}

export function getAutomationRunLinkConsumeKey({
	type,
	id,
	focusRequestId,
}: {
	type: "terminal" | "chat";
	id: string;
	focusRequestId: string | undefined;
}): string {
	return focusRequestId
		? `${type}:${id}:focus:${focusRequestId}`
		: `${type}:${id}`;
}

export function terminalSessionBelongsToWorkspace({
	sessions,
	terminalId,
	workspaceId,
}: {
	sessions: Array<{ terminalId: string; workspaceId: string }>;
	terminalId: string;
	workspaceId: string;
}): boolean {
	return sessions.some(
		(session) =>
			session.terminalId === terminalId && session.workspaceId === workspaceId,
	);
}
