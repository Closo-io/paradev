import { describe, expect, test } from "bun:test";
import { isWorkspacesOverviewPath } from "./isWorkspacesOverviewPath";

describe("isWorkspacesOverviewPath", () => {
	test("matches only the workspaces overview route so the sidebar hides there alone", () => {
		expect(isWorkspacesOverviewPath("/workspaces")).toBe(true);
		expect(isWorkspacesOverviewPath("/workspaces/")).toBe(true);
		expect(isWorkspacesOverviewPath("/tasks")).toBe(false);
		expect(isWorkspacesOverviewPath("/workspace/ws-1")).toBe(false);
		expect(isWorkspacesOverviewPath("/plugins")).toBe(false);
	});
});
