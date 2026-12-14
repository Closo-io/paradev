import type { WorkspaceState, WorkspaceStore } from "@superset/panes";
import type { PaneViewerData } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import type { StoreApi } from "zustand";

export type PaneLayoutSlot = "paneLayout" | "rightPaneLayout";

type PaneLayoutStore = StoreApi<WorkspaceStore<PaneViewerData>>;

const stores = new Map<string, PaneLayoutStore>();
const lastLocalLayouts = new WeakMap<
	PaneLayoutStore,
	WorkspaceState<PaneViewerData>
>();

/** Records a layout written locally so a lagging live-query echo cannot revert it. */
export function recordLocalPaneLayoutWrite(
	store: PaneLayoutStore,
	layout: WorkspaceState<PaneViewerData>,
): void {
	lastLocalLayouts.set(store, layout);
}

export function getLocalPaneLayoutWrite(
	store: PaneLayoutStore,
): WorkspaceState<PaneViewerData> | undefined {
	return lastLocalLayouts.get(store);
}
const registryListeners = new Set<() => void>();

const storeKey = (workspaceId: string, slot: PaneLayoutSlot) =>
	`${workspaceId}:${slot}`;

export function subscribeV2PaneLayoutStoreRegistry(
	listener: () => void,
): () => void {
	registryListeners.add(listener);
	return () => {
		registryListeners.delete(listener);
	};
}

/** Pane layouts mounted in this renderer, so outside edits apply live. */
export function registerV2PaneLayoutStore(
	workspaceId: string,
	slot: PaneLayoutSlot,
	store: PaneLayoutStore,
): () => void {
	const key = storeKey(workspaceId, slot);
	stores.set(key, store);
	for (const listener of registryListeners) listener();
	return () => {
		if (stores.get(key) === store) {
			stores.delete(key);
			for (const listener of registryListeners) listener();
		}
	};
}

export function getV2PaneLayoutStore(
	workspaceId: string,
	slot: PaneLayoutSlot,
): PaneLayoutStore | undefined {
	return stores.get(storeKey(workspaceId, slot));
}

export function subscribeV2PaneLayoutStore(
	workspaceId: string,
	slot: PaneLayoutSlot,
	listener: () => void,
): () => void {
	const key = storeKey(workspaceId, slot);
	let current = stores.get(key);
	let unsubscribe = current?.subscribe(listener);
	const onRegistryChange = () => {
		const next = stores.get(key);
		if (next === current) return;
		unsubscribe?.();
		current = next;
		unsubscribe = current?.subscribe(listener);
		listener();
	};
	registryListeners.add(onRegistryChange);
	return () => {
		unsubscribe?.();
		registryListeners.delete(onRegistryChange);
	};
}
