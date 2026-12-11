import { create } from "zustand";
import { persist } from "zustand/middleware";

export const RAIL_PINS_STORAGE_KEY = "rail-pins";

export const DEFAULT_RAIL_PINS = {
	workspaces: true,
	techLeads: true,
	chat: false,
	pages: true,
	plugins: true,
	automations: true,
	tasks: true,
	pullRequests: true,
} as const satisfies Record<string, boolean>;

export const ORG_TAB_PREFIX = "org-tab:";
const MAX_ORG_TAB_PINS = 20;

export type BuiltInRailDestinationId = keyof typeof DEFAULT_RAIL_PINS;
export type OrgRailTabId = `${typeof ORG_TAB_PREFIX}${string}`;
export type RailDestinationId = BuiltInRailDestinationId | OrgRailTabId;

export type RailPinOverrides = Partial<Record<RailDestinationId, boolean>>;

export function isOrgRailTabId(id: string): id is OrgRailTabId {
	const tabId = id.slice(ORG_TAB_PREFIX.length);
	return id.startsWith(ORG_TAB_PREFIX) && /^[a-z0-9][a-z0-9-]*$/.test(tabId);
}

export function orgTabRailId(tabId: string): OrgRailTabId {
	return `${ORG_TAB_PREFIX}${tabId}`;
}

export function isKnownRailDestinationId(id: string): id is RailDestinationId {
	return id in DEFAULT_RAIL_PINS || isOrgRailTabId(id);
}

function defaultPinned(id: RailDestinationId): boolean {
	return isOrgRailTabId(id) ? true : DEFAULT_RAIL_PINS[id];
}

export function isRailDestinationPinned(
	overrides: RailPinOverrides,
	id: RailDestinationId,
): boolean {
	return overrides[id] ?? defaultPinned(id);
}

export function withRailPin(
	overrides: RailPinOverrides,
	id: RailDestinationId,
	isPinned: boolean,
): RailPinOverrides {
	const { [id]: _previous, ...rest } = overrides;
	return isPinned === defaultPinned(id) ? rest : { ...rest, [id]: isPinned };
}

const DEFAULT_RAIL_ORDER = Object.keys(
	DEFAULT_RAIL_PINS,
) as BuiltInRailDestinationId[];

export function resolveRailOrder(
	savedOrder: readonly RailDestinationId[],
	availableOrgTabs: readonly OrgRailTabId[] = [],
): RailDestinationId[] {
	const saved = [...new Set(savedOrder)].filter(isKnownRailDestinationId);
	const builtIns = DEFAULT_RAIL_ORDER.filter((id) => !saved.includes(id));
	const extras = [...new Set(availableOrgTabs)].filter(
		(id) => isOrgRailTabId(id) && !saved.includes(id),
	);
	return [...saved, ...builtIns, ...extras];
}

export function withRailOrder(
	savedOrder: readonly RailDestinationId[],
	visibleOrder: readonly RailDestinationId[],
): RailDestinationId[] {
	const queue = [...visibleOrder];
	const next = resolveRailOrder(savedOrder).map((id) =>
		visibleOrder.includes(id) ? (queue.shift() ?? id) : id,
	);
	return next.every((id, index) => id === DEFAULT_RAIL_ORDER[index])
		? []
		: next;
}

export function pruneOrgRailTabs(
	overrides: RailPinOverrides,
	order: readonly RailDestinationId[],
	availableOrgTabs: readonly OrgRailTabId[],
): { pinOverrides: RailPinOverrides; order: RailDestinationId[] } {
	const available = new Set(availableOrgTabs);
	const entries = Object.entries(overrides).filter(
		([id]) => !isOrgRailTabId(id) || available.has(id as OrgRailTabId),
	);
	const keptOrder = order.filter(
		(id) => !isOrgRailTabId(id) || available.has(id),
	);
	return {
		pinOverrides:
			entries.length === Object.keys(overrides).length
				? overrides
				: Object.fromEntries(entries),
		order: keptOrder.length === order.length ? [...order] : keptOrder,
	};
}

export function sanitizeRailPins(persisted: unknown): {
	pinOverrides: RailPinOverrides;
	order: RailDestinationId[];
} {
	const { pinOverrides, order } = (persisted ?? {}) as Record<string, unknown>;
	const overrides =
		pinOverrides && typeof pinOverrides === "object" ? pinOverrides : {};
	let orgCount = 0;
	const cleanOverrides: [string, boolean][] = [];
	for (const [id, isPinned] of Object.entries(overrides)) {
		if (!isKnownRailDestinationId(id) || typeof isPinned !== "boolean")
			continue;
		if (isOrgRailTabId(id)) {
			if (orgCount >= MAX_ORG_TAB_PINS) continue;
			orgCount++;
		}
		cleanOverrides.push([id, isPinned]);
	}
	let orgOrderCount = 0;
	const cleanOrder = Array.isArray(order)
		? order.filter((id): id is RailDestinationId => {
				if (typeof id !== "string" || !isKnownRailDestinationId(id))
					return false;
				if (isOrgRailTabId(id)) {
					if (orgOrderCount >= MAX_ORG_TAB_PINS) return false;
					orgOrderCount++;
				}
				return true;
			})
		: [];
	return {
		pinOverrides: Object.fromEntries(cleanOverrides),
		order: withRailOrder(cleanOrder, []),
	};
}

interface RailPinsState {
	pinOverrides: RailPinOverrides;
	order: RailDestinationId[];
	setPinned: (id: RailDestinationId, isPinned: boolean) => void;
	setVisibleOrder: (visibleOrder: RailDestinationId[]) => void;
	reconcileOrgTabs: (availableOrgTabs: OrgRailTabId[]) => void;
}

/** A fixed-size singleton per profile; org-tab entries are capped and pruned against the profile. */
export const useRailPinsStore = create<RailPinsState>()(
	persist(
		(set) => ({
			pinOverrides: {},
			order: [],
			setPinned: (id, isPinned) =>
				set((state) => ({
					pinOverrides: withRailPin(state.pinOverrides, id, isPinned),
				})),
			setVisibleOrder: (visibleOrder) =>
				set((state) => ({ order: withRailOrder(state.order, visibleOrder) })),
			reconcileOrgTabs: (availableOrgTabs) =>
				set((state) => {
					const next = pruneOrgRailTabs(
						state.pinOverrides,
						state.order,
						availableOrgTabs,
					);
					return next.pinOverrides === state.pinOverrides &&
						next.order === state.order
						? state
						: next;
				}),
		}),
		{
			name: RAIL_PINS_STORAGE_KEY,
			version: 1,
			merge: (persisted, current) => ({
				...current,
				...sanitizeRailPins(persisted),
			}),
		},
	),
);
