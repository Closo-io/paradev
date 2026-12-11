import {
	type CreatePaneInput,
	createWorkspaceStore,
	type WorkspaceState,
} from "@superset/panes";
import type { PaneViewerData, TerminalPaneData } from "../../../../types";
import {
	agentPaneClaims,
	isAgentPane,
	paneClaimKeys,
} from "../../../../utils/agentPaneClaims";
import {
	type ChatConversation,
	chatConversations,
	type ListedChatSession,
} from "../chatConversations";

type Layout = WorkspaceState<PaneViewerData>;

export interface ListedTerminalSession {
	terminalId: string;
	createdAt?: number;
}

export interface AgentTabHiding {
	isChatClosedHere: (sessionId: string) => boolean;
	isChatTerminalHidden: (terminalId: string) => boolean;
	isTerminalHidden: (terminalId: string) => boolean;
	isChatReopenedHere: (sessionId: string) => boolean;
}

export interface ReconcileAgentTabsInput {
	main: Layout;
	linked: readonly Layout[];
	chats?: readonly ListedChatSession[];
	terminals?: readonly ListedTerminalSession[];
	presetFor: (harness: string) => string | null | undefined;
	hiding: AgentTabHiding;
	shownFromStoredChats?: ReadonlySet<string>;
	openedEmpty: boolean;
}

export interface ReconcileAgentTabsResult {
	main: Layout;
	linked: Layout[];
	changed: boolean;
}

interface PaneRef {
	area: number;
	tabId: string;
	paneId: string;
}

interface NewTab {
	at: number;
	pane: CreatePaneInput<PaneViewerData>;
}

/**
 * Keeps open agent tabs consistent without spawning tabs for background chats:
 * tabs open only when the user asks for a session. A chat explicitly stopped
 * elsewhere loses its pane; duplicates collapse to the oldest tab. Idempotent.
 */
export function reconcileAgentTabs(
	input: ReconcileAgentTabsInput,
): ReconcileAgentTabsResult {
	const areas = [input.main, ...input.linked];
	const removals = panesToRemove(input, areas);
	const kept = areas.map((layout, area) =>
		withoutPanes(
			layout,
			removals.filter((ref) => ref.area === area),
		),
	);
	const [keptMain, ...keptLinked] = kept as [Layout, ...Layout[]];
	const newTabs = tabsToAdd(input, kept);
	if (removals.length === 0 && newTabs.length === 0) {
		return { main: input.main, linked: [...input.linked], changed: false };
	}
	return {
		main: withNewTabs(keptMain, newTabs),
		linked: keptLinked,
		changed: true,
	};
}

function panesToRemove(
	input: ReconcileAgentTabsInput,
	areas: readonly Layout[],
): PaneRef[] {
	const chatById = new Map(
		(input.chats ?? []).map((chat) => [chat.sessionId, chat]),
	);
	const conversations = chatConversations(input.chats ?? []);
	const conversationOf = new Map(
		conversations.flatMap((conversation) =>
			conversation.sessionIds.map((sessionId) => [sessionId, conversation]),
		),
	);
	const openOnTerminal = new Set(
		conversations.flatMap((conversation) =>
			conversation.open ? terminalsOf(conversation) : [],
		),
	);
	const panes = panesOldestTabFirst(areas).filter(({ pane }) =>
		isAgentPane(pane),
	);
	const shownSessions = new Set<string>();
	const shownChatTerminals = new Set<string>();
	const removals: PaneRef[] = [];
	for (const { area, tab, pane } of panes) {
		if (pane.kind !== "chat-v3") continue;
		const { terminalId, sessionId } = paneClaimKeys(pane);
		if (!sessionId) continue;
		if (
			shownSessions.has(sessionId) ||
			(terminalId && shownChatTerminals.has(terminalId)) ||
			(input.chats &&
				!(terminalId && openOnTerminal.has(terminalId)) &&
				(closedByUserElsewhere(input, chatById, conversationOf, sessionId) ||
					storedChatTheBoxClosed(input, chatById, sessionId)))
		) {
			removals.push({ area, tabId: tab.id, paneId: pane.id });
			continue;
		}
		shownSessions.add(sessionId);
		if (terminalId) shownChatTerminals.add(terminalId);
	}
	const shownTerminals = new Set<string>();
	for (const { area, tab, pane } of panes) {
		if (pane.kind !== "terminal") continue;
		const { terminalId } = paneClaimKeys(pane);
		if (!terminalId) continue;
		if (shownTerminals.has(terminalId) || shownChatTerminals.has(terminalId)) {
			removals.push({ area, tabId: tab.id, paneId: pane.id });
			continue;
		}
		shownTerminals.add(terminalId);
	}
	return removals;
}

function panesOldestTabFirst(areas: readonly Layout[]) {
	return areas
		.flatMap((layout, area) =>
			layout.tabs.flatMap((tab) =>
				Object.values(tab.panes).map((pane) => ({ area, tab, pane })),
			),
		)
		.map((entry, order) => ({ ...entry, order }))
		.sort(
			(a, b) =>
				(a.tab.createdAt ?? 0) - (b.tab.createdAt ?? 0) || a.order - b.order,
		);
}

function closedByUserElsewhere(
	input: ReconcileAgentTabsInput,
	chatById: ReadonlyMap<string, ListedChatSession>,
	conversationOf: ReadonlyMap<string, ChatConversation>,
	sessionId: string,
): boolean {
	const chat = chatById.get(sessionId);
	return (
		chat?.closedByUser === true &&
		!chat.live &&
		!conversationOf.get(sessionId)?.open &&
		!input.hiding.isChatReopenedHere(sessionId)
	);
}

function storedChatTheBoxClosed(
	input: ReconcileAgentTabsInput,
	chatById: ReadonlyMap<string, ListedChatSession>,
	sessionId: string,
): boolean {
	const chat = chatById.get(sessionId);
	return (
		!!input.shownFromStoredChats?.has(sessionId) &&
		!(chat && !chat.closedAt) &&
		!input.hiding.isChatReopenedHere(sessionId)
	);
}

function terminalsOf(conversation: ChatConversation): string[] {
	return [
		conversation.key,
		conversation.current.terminalId,
		conversation.current.launchTerminalId,
	].filter((id): id is string => !!id);
}

function tabsToAdd(
	input: ReconcileAgentTabsInput,
	areas: readonly Layout[],
): NewTab[] {
	const claims = agentPaneClaims(areas);
	for (const conversation of chatConversations(input.chats ?? [])) {
		for (const terminalId of terminalsOf(conversation)) {
			claims.terminalIds.add(terminalId);
		}
	}
	const newTabs: NewTab[] = [];
	for (const terminal of input.terminals ?? []) {
		const { terminalId } = terminal;
		if (claims.terminalIds.has(terminalId)) continue;
		if (input.hiding.isTerminalHidden(terminalId)) continue;
		claims.terminalIds.add(terminalId);
		newTabs.push({
			at: terminal.createdAt ?? 0,
			pane: {
				kind: "terminal",
				data: { terminalId } satisfies TerminalPaneData,
			},
		});
	}
	return newTabs.sort((a, b) => a.at - b.at);
}

function withoutPanes(layout: Layout, refs: readonly PaneRef[]): Layout {
	if (refs.length === 0) return layout;
	const store = createWorkspaceStore<PaneViewerData>({ initialState: layout });
	for (const { tabId, paneId } of refs) {
		store.getState().closePane({ tabId, paneId, intent: "remove" });
	}
	return snapshot(store.getState());
}

function withNewTabs(layout: Layout, newTabs: readonly NewTab[]): Layout {
	if (newTabs.length === 0) return layout;
	const store = createWorkspaceStore<PaneViewerData>({ initialState: layout });
	const addedTabIds: string[] = [];
	for (const newTab of newTabs) {
		store.getState().addTab({ panes: [newTab.pane], focus: false });
		const tabId = store.getState().activeTabId;
		if (!tabId) continue;
		addedTabIds.push(tabId);
	}
	const selected = tabToSelect({
		layout,
		oldestAddedTabId: addedTabIds[0] ?? null,
	});
	if (selected) store.getState().setActiveTab(selected);
	return snapshot(store.getState());
}

function tabToSelect({
	layout,
	oldestAddedTabId,
}: {
	layout: Layout;
	oldestAddedTabId: string | null;
}): string | null {
	const usersTab = layout.tabs.some((tab) => tab.id === layout.activeTabId)
		? layout.activeTabId
		: null;
	return usersTab ?? oldestAddedTabId;
}

function snapshot(state: Layout): Layout {
	return {
		version: state.version,
		tabs: state.tabs,
		activeTabId: state.activeTabId,
	};
}
