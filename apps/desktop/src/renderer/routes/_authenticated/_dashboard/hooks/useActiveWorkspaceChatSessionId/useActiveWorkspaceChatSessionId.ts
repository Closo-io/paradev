import type { WorkspaceStore } from "@superset/panes";
import { useRouterState } from "@tanstack/react-router";
import { useCallback, useRef, useSyncExternalStore } from "react";
import type {
	ChatPaneData,
	PaneViewerData,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import { useRightPaneFullScreen } from "renderer/stores/right-pane-full-screen";
import {
	getV2PaneLayoutStore,
	type PaneLayoutSlot,
	subscribeV2PaneLayoutStore,
} from "renderer/stores/v2-pane-layout-stores";
import type { StoreApi } from "zustand";

const SLOTS: readonly PaneLayoutSlot[] = ["paneLayout", "rightPaneLayout"];

export interface ActiveChatIds {
	sessionId: string | null;
	terminalId: string | null;
	harnessSessionId: string | null;
}

const EMPTY_IDS: ActiveChatIds = {
	sessionId: null,
	terminalId: null,
	harnessSessionId: null,
};

function activeChatInStore(
	store: StoreApi<WorkspaceStore<PaneViewerData>> | undefined,
): ActiveChatIds | null {
	if (!store) return null;
	const { tabs, activeTabId } = store.getState();
	const tab = tabs.find((candidate) => candidate.id === activeTabId);
	if (!tab) return null;
	const panes = Object.values(tab.panes);
	const pane =
		panes.find((candidate) => candidate.id === tab.activePaneId) ?? panes[0];
	if (pane?.kind !== "chat-v3") return null;
	const data = pane.data as ChatPaneData;
	if (!data.sessionId && !data.terminalId && !data.agent?.sessionId)
		return null;
	return {
		sessionId: data.sessionId ?? null,
		terminalId: data.terminalId ?? null,
		harnessSessionId: data.agent?.sessionId ?? null,
	};
}

function readActiveChatIds(workspaceId: string | null): ActiveChatIds {
	if (!workspaceId) return EMPTY_IDS;
	const fullScreen =
		useRightPaneFullScreen.getState().fullScreen?.workspaceId === workspaceId;
	if (fullScreen) {
		return (
			activeChatInStore(getV2PaneLayoutStore(workspaceId, "rightPaneLayout")) ??
			EMPTY_IDS
		);
	}
	return (
		activeChatInStore(getV2PaneLayoutStore(workspaceId, "paneLayout")) ??
		activeChatInStore(getV2PaneLayoutStore(workspaceId, "rightPaneLayout")) ??
		EMPTY_IDS
	);
}

export function matchesActiveChat(
	ids: ActiveChatIds,
	candidate: {
		sessionId: string;
		launchTerminalId?: string | null;
		harnessSessionId?: string | null;
	},
): boolean {
	return Boolean(
		(ids.sessionId !== null && ids.sessionId === candidate.sessionId) ||
			(ids.terminalId !== null &&
				(ids.terminalId === candidate.sessionId ||
					(candidate.launchTerminalId !== null &&
						candidate.launchTerminalId !== undefined &&
						ids.terminalId === candidate.launchTerminalId))) ||
			(ids.harnessSessionId !== null &&
				candidate.harnessSessionId != null &&
				ids.harnessSessionId === candidate.harnessSessionId),
	);
}

export function useActiveWorkspaceChatSessionId(): ActiveChatIds {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const workspaceMatch = /^\/workspace\/([^/?#]+)/.exec(pathname);
	const workspaceId = workspaceMatch?.[1] ?? null;
	const cacheRef = useRef<ActiveChatIds>(EMPTY_IDS);

	const subscribe = useCallback(
		(onChange: () => void) => {
			if (!workspaceId) return () => {};
			const unsubscribers = [
				useRightPaneFullScreen.subscribe(onChange),
				...SLOTS.map((slot) =>
					subscribeV2PaneLayoutStore(workspaceId, slot, onChange),
				),
			];
			return () => {
				for (const unsubscribe of unsubscribers) unsubscribe();
			};
		},
		[workspaceId],
	);

	const getSnapshot = useCallback(() => {
		const next = readActiveChatIds(workspaceId);
		const prev = cacheRef.current;
		if (
			prev.sessionId === next.sessionId &&
			prev.terminalId === next.terminalId &&
			prev.harnessSessionId === next.harnessSessionId
		) {
			return prev;
		}
		cacheRef.current = next;
		return next;
	}, [workspaceId]);

	return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_IDS);
}
