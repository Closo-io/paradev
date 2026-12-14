import { describe, expect, it } from "bun:test";
import { createWorkspaceStore, type WorkspaceState } from "@superset/panes";
import {
	isStaleLayoutEcho,
	preserveLocalPaneSelection,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/useWorkspacePaneLayout/utils/preserveLocalPaneSelection";
import type { PaneViewerData } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import { getPaneKey } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/getPaneKey";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import {
	getLocalPaneLayoutWrite,
	registerV2PaneLayoutStore,
} from "renderer/stores/v2-pane-layout-stores";
import { runPaneLayoutOp } from "./runPaneLayoutOp";

interface Row {
	paneLayout: WorkspaceState<PaneViewerData>;
	rightPaneLayout: WorkspaceState<PaneViewerData>;
	rightSidebarOpen: boolean;
}

function fakeCollections(row: Row, id = "ws-hidden") {
	const rows = new Map([[id, row]]);
	const workspaceLocalState = {
		get: (id: string) => rows.get(id),
		update: (id: string, mutate: (draft: Row) => void) => {
			const current = rows.get(id);
			if (!current) return;
			const draft = structuredClone(current);
			mutate(draft);
			rows.set(id, draft);
		},
	};
	return { workspaceLocalState } as unknown as Pick<
		AppCollections,
		"workspaceLocalState"
	>;
}

describe("runPaneLayoutOp", () => {
	it("closes the sidebar of a workspace that is not shown when its last pane closes", () => {
		const collections = fakeCollections({
			paneLayout: { version: 1, tabs: [], activeTabId: null },
			rightPaneLayout: {
				version: 1,
				activeTabId: "tab-1",
				tabs: [
					{
						id: "tab-1",
						createdAt: 1,
						activePaneId: "browser-1",
						layout: { type: "pane", paneId: "browser-1" },
						panes: {
							"browser-1": {
								id: "browser-1",
								kind: "browser",
								data: { url: "http://localhost:3000" } as PaneViewerData,
							},
						},
					},
				],
			},
			rightSidebarOpen: true,
		});

		const { layout } = runPaneLayoutOp(collections, "ws-hidden", {
			type: "close",
			paneId: "browser-1",
		});

		expect(layout.sidebar?.tabs).toEqual([]);
		expect(layout.sidebar?.open).toBe(false);
		expect(
			collections.workspaceLocalState.get("ws-hidden")?.rightSidebarOpen,
		).toBe(false);
	});

	it("keeps a newly opened session tab focused across a lagging live-query sync", () => {
		const workspaceId = "11111111-1111-4111-8111-111111111111";
		const layoutA: WorkspaceState<PaneViewerData> = {
			version: 1,
			activeTabId: "tab-a",
			tabs: [
				{
					id: "tab-a",
					createdAt: 1,
					activePaneId: "pane-a",
					layout: { type: "pane", paneId: "pane-a" },
					panes: {
						"pane-a": {
							id: "pane-a",
							kind: "chat-v3",
							data: {
								sessionId: "sess-a",
								terminalId: "sess-a",
								agent: { id: "kimi" },
							},
						},
					},
				},
			],
		};
		const collections = fakeCollections(
			{
				paneLayout: layoutA,
				rightPaneLayout: { version: 1, tabs: [], activeTabId: null },
				rightSidebarOpen: false,
			},
			workspaceId,
		);
		const store = createWorkspaceStore<PaneViewerData>({
			initialState: layoutA,
			getPaneKey,
		});
		const unregister = registerV2PaneLayoutStore(
			workspaceId,
			"paneLayout",
			store,
		);
		try {
			const { tabId } = runPaneLayoutOp(collections, workspaceId, {
				type: "newTab",
				chat: { sessionId: "sess-b", terminalId: "sess-b", agentId: "kimi" },
				focus: true,
			});
			const current = store.getState();
			const currentLayout = {
				version: current.version,
				tabs: current.tabs,
				activeTabId: current.activeTabId,
			};
			expect(current.activeTabId).toBe(tabId);
			expect(
				collections.workspaceLocalState.get(workspaceId)?.paneLayout
					.activeTabId,
			).toBe(tabId);

			const localWrite = getLocalPaneLayoutWrite(store);
			expect(localWrite).toBeDefined();
			if (!localWrite) return;

			const staleIncoming: WorkspaceState<PaneViewerData> = layoutA;
			expect(isStaleLayoutEcho(currentLayout, localWrite, staleIncoming)).toBe(
				true,
			);
			const afterFreshEcho = preserveLocalPaneSelection(
				currentLayout,
				collections.workspaceLocalState.get(workspaceId)?.paneLayout ??
					staleIncoming,
			);
			expect(afterFreshEcho.activeTabId).toBe(tabId);
			expect(afterFreshEcho.tabs).toHaveLength(2);
		} finally {
			unregister();
		}
	});

	it("persists focus-only newTab on an already-open session tab", () => {
		const workspaceId = "22222222-2222-4222-8222-222222222222";
		const base = fakeCollections(
			{
				paneLayout: { version: 1, tabs: [], activeTabId: null },
				rightPaneLayout: { version: 1, tabs: [], activeTabId: null },
				rightSidebarOpen: false,
			},
			workspaceId,
		);
		const store = createWorkspaceStore<PaneViewerData>({
			initialState: { version: 1, tabs: [], activeTabId: null },
			getPaneKey,
		});
		const unregister = registerV2PaneLayoutStore(
			workspaceId,
			"paneLayout",
			store,
		);
		try {
			const first = runPaneLayoutOp(base, workspaceId, {
				type: "newTab",
				chat: { sessionId: "sess-a", terminalId: "sess-a", agentId: "kimi" },
				focus: true,
			});
			const second = runPaneLayoutOp(base, workspaceId, {
				type: "newTab",
				chat: { sessionId: "sess-b", terminalId: "sess-b", agentId: "kimi" },
				focus: true,
			});
			if (!first.paneId) throw new Error("expected a pane id");
			runPaneLayoutOp(base, workspaceId, {
				type: "focus",
				paneId: first.paneId,
			});
			expect(store.getState().activeTabId).toBe(first.tabId);

			const refocused = runPaneLayoutOp(base, workspaceId, {
				type: "newTab",
				chat: { sessionId: "sess-b", terminalId: "sess-b", agentId: "kimi" },
				focus: true,
			});
			expect(refocused.tabId).toBe(second.tabId);
			expect(store.getState().activeTabId).toBe(second.tabId);
			expect(
				base.workspaceLocalState.get(workspaceId)?.paneLayout.activeTabId,
			).toBe(second.tabId);
		} finally {
			unregister();
		}
	});
});
