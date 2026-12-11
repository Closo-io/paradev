import { beforeEach, describe, expect, test } from "bun:test";
import {
	isSessionCollapsed,
	MAX_SESSION_COLLAPSE_OVERRIDES,
	SESSION_TREE_COLLAPSE_STORAGE_KEY,
	sanitizeSessionCollapseOverrides,
	useSessionTreeCollapseStore,
	withSessionCollapsed,
} from "./session-tree-collapse";

describe("session-tree-collapse", () => {
	beforeEach(() => {
		localStorage.removeItem(SESSION_TREE_COLLAPSE_STORAGE_KEY);
		useSessionTreeCollapseStore.setState({ overrides: {} });
	});

	test("defaults to collapsed until the user overrides a node", () => {
		expect(isSessionCollapsed({}, "root", true)).toBe(true);
		const expanded = withSessionCollapsed({}, "root", false);
		expect(isSessionCollapsed(expanded, "root", true)).toBe(false);
		const collapsedAgain = withSessionCollapsed(expanded, "root", true);
		expect(isSessionCollapsed(collapsedAgain, "root", false)).toBe(true);
	});

	test("evicts the oldest override beyond the cap and refreshes recently toggled ids", () => {
		let overrides: Record<string, boolean> = {};
		for (let index = 0; index < MAX_SESSION_COLLAPSE_OVERRIDES; index++) {
			overrides = withSessionCollapsed(overrides, `s-${index}`, false);
		}
		overrides = withSessionCollapsed(overrides, "s-0", true);
		overrides = withSessionCollapsed(
			overrides,
			"s-new",
			false,
			MAX_SESSION_COLLAPSE_OVERRIDES,
		);
		expect(Object.keys(overrides)).toHaveLength(MAX_SESSION_COLLAPSE_OVERRIDES);
		expect(overrides["s-1"]).toBeUndefined();
		expect(overrides["s-0"]).toBe(true);
		expect(overrides["s-new"]).toBe(false);
	});

	test("store persists explicit toggles to localStorage and sanitizes bad payloads", () => {
		useSessionTreeCollapseStore.getState().toggle("root", true);
		const saved = JSON.parse(
			localStorage.getItem(SESSION_TREE_COLLAPSE_STORAGE_KEY) ?? "{}",
		);
		expect(saved.state.overrides).toEqual({ root: false });
		expect(sanitizeSessionCollapseOverrides(null)).toEqual({});
		expect(
			sanitizeSessionCollapseOverrides({
				overrides: { good: false, bad: "yes" },
			}),
		).toEqual({ good: false });
	});
});
