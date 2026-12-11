import { create } from "zustand";
import { persist } from "zustand/middleware";

export const SESSION_TREE_COLLAPSE_STORAGE_KEY = "session-tree-collapse";
export const MAX_SESSION_COLLAPSE_OVERRIDES = 400;

export type SessionCollapseOverrides = Record<string, boolean>;

export function isSessionCollapsed(
	overrides: Readonly<SessionCollapseOverrides>,
	sessionId: string,
	defaultCollapsed = true,
): boolean {
	return overrides[sessionId] ?? defaultCollapsed;
}

export function withSessionCollapsed(
	overrides: Readonly<SessionCollapseOverrides>,
	sessionId: string,
	collapsed: boolean,
	maxEntries = MAX_SESSION_COLLAPSE_OVERRIDES,
): SessionCollapseOverrides {
	const next: SessionCollapseOverrides = {};
	for (const [id, value] of Object.entries(overrides)) {
		if (id !== sessionId) next[id] = value;
	}
	next[sessionId] = collapsed;
	const keys = Object.keys(next);
	const excess = keys.length - Math.max(1, maxEntries);
	for (let index = 0; index < excess; index++) {
		const oldest = keys[index];
		if (oldest) delete next[oldest];
	}
	return next;
}

export function sanitizeSessionCollapseOverrides(
	value: unknown,
): SessionCollapseOverrides {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	const raw =
		"overrides" in value ? (value as { overrides?: unknown }).overrides : value;
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const valid: SessionCollapseOverrides = {};
	for (const [id, collapsed] of Object.entries(raw)) {
		if (typeof collapsed === "boolean") valid[id] = collapsed;
	}
	return Object.keys(valid).length > MAX_SESSION_COLLAPSE_OVERRIDES
		? Object.fromEntries(
				Object.entries(valid).slice(-MAX_SESSION_COLLAPSE_OVERRIDES),
			)
		: valid;
}

interface SessionTreeCollapseState {
	overrides: SessionCollapseOverrides;
	setCollapsed: (sessionId: string, collapsed: boolean) => void;
	toggle: (sessionId: string, currentlyCollapsed: boolean) => void;
}

export const useSessionTreeCollapseStore = create<SessionTreeCollapseState>()(
	persist(
		(set) => ({
			overrides: {},
			setCollapsed: (sessionId, collapsed) =>
				set((state) => ({
					overrides: withSessionCollapsed(
						state.overrides,
						sessionId,
						collapsed,
					),
				})),
			toggle: (sessionId, currentlyCollapsed) =>
				set((state) => ({
					overrides: withSessionCollapsed(
						state.overrides,
						sessionId,
						!currentlyCollapsed,
					),
				})),
		}),
		{
			name: SESSION_TREE_COLLAPSE_STORAGE_KEY,
			version: 0,
			partialize: (state) => ({ overrides: state.overrides }),
			merge: (persisted, current) => ({
				...current,
				overrides: sanitizeSessionCollapseOverrides(persisted),
			}),
		},
	),
);
