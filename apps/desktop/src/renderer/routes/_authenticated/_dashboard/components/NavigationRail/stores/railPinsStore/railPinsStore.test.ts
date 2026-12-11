import { describe, expect, test } from "bun:test";
import {
	isOrgRailTabId,
	isRailDestinationPinned,
	orgTabRailId,
	pruneOrgRailTabs,
	resolveRailOrder,
	sanitizeRailPins,
	withRailOrder,
	withRailPin,
} from "./railPinsStore";

describe("isRailDestinationPinned", () => {
	test("uses the default until the user overrides it", () => {
		expect(isRailDestinationPinned({}, "workspaces")).toBe(true);
		expect(isRailDestinationPinned({}, "chat")).toBe(false);
	});

	test("an override wins over the default in both directions", () => {
		const overrides = { workspaces: false, chat: true };
		expect(isRailDestinationPinned(overrides, "workspaces")).toBe(false);
		expect(isRailDestinationPinned(overrides, "chat")).toBe(true);
	});
});

describe("withRailPin", () => {
	test("drops the override when the choice matches the default again", () => {
		const unpinned = withRailPin({}, "tasks", false);
		expect(unpinned).toEqual({ tasks: false });
		expect(withRailPin(unpinned, "tasks", true)).toEqual({});
	});
});

describe("withRailOrder", () => {
	test("reorders the visible sections and leaves hidden ones in their slot", () => {
		const order = withRailOrder(
			[],
			["tasks", "workspaces", "pages", "automations", "pullRequests"],
		);
		expect(order).toEqual([
			"tasks",
			"techLeads",
			"chat",
			"workspaces",
			"plugins",
			"pages",
			"automations",
			"pullRequests",
		]);
	});

	test("stores nothing when the order is the default again", () => {
		const moved = withRailOrder([], ["chat", "workspaces", "techLeads"]);
		expect(resolveRailOrder(moved).slice(0, 3)).toEqual([
			"chat",
			"workspaces",
			"techLeads",
		]);
		expect(withRailOrder(moved, ["workspaces", "techLeads", "chat"])).toEqual(
			[],
		);
	});
});

describe("sanitizeRailPins", () => {
	test("falls back to the defaults when the saved value has the wrong shape", () => {
		expect(sanitizeRailPins(null)).toEqual({ pinOverrides: {}, order: [] });
		expect(sanitizeRailPins({ pinOverrides: null, order: "tasks" })).toEqual({
			pinOverrides: {},
			order: [],
		});
	});

	test("drops unknown sections, wrong value types and repeated ids", () => {
		const { pinOverrides, order } = sanitizeRailPins({
			pinOverrides: { tasks: false, chat: "yes", removed: true },
			order: ["tasks", "removed", "tasks", 3, "workspaces"],
		});
		expect(pinOverrides).toEqual({ tasks: false });
		expect(order.slice(0, 2)).toEqual(["tasks", "workspaces"]);
		expect(new Set(order).size).toBe(order.length);
	});
});

describe("organization rail tabs", () => {
	const atlas = orgTabRailId("atlas");

	test("org-tab ids are pinned by default and validate their slug", () => {
		expect(isOrgRailTabId(atlas)).toBe(true);
		expect(isOrgRailTabId("org-tab:")).toBe(false);
		expect(isOrgRailTabId("org-tab:../bad")).toBe(false);
		expect(isRailDestinationPinned({}, atlas)).toBe(true);
		expect(withRailPin({}, atlas, false)).toEqual({ [atlas]: false });
		expect(withRailPin({ [atlas]: false }, atlas, true)).toEqual({});
	});

	test("old persisted state without org tabs keeps its exact pins and order", () => {
		const legacy = sanitizeRailPins({
			pinOverrides: { tasks: false, chat: true },
			order: ["tasks", "workspaces"],
		});
		expect(legacy.pinOverrides).toEqual({ tasks: false, chat: true });
		expect(legacy.order.slice(0, 2)).toEqual(["tasks", "workspaces"]);
		expect(resolveRailOrder(legacy.order, [atlas])).toEqual([
			...legacy.order,
			atlas,
		]);
	});

	test("sanitize keeps org tabs and pruneOrgRailTabs drops removed ones", () => {
		const saved = sanitizeRailPins({
			pinOverrides: { [atlas]: false, "org-tab:bad/../id": false },
			order: ["workspaces", atlas],
		});
		expect(saved.pinOverrides).toEqual({ [atlas]: false });
		expect(saved.order.slice(0, 2)).toEqual(["workspaces", atlas]);

		const pruned = pruneOrgRailTabs(saved.pinOverrides, saved.order, []);
		expect(pruned.pinOverrides).toEqual({});
		expect(pruned.order).not.toContain(atlas);
		expect(pruned.order[0]).toBe("workspaces");
	});
});
