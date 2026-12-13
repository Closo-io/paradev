import { describe, expect, test } from "bun:test";
import {
	filterStandaloneSessionRows,
	organizedWorkspaceIdsFromSessions,
} from "./filterStandaloneSessionRows";

describe("standalone session deduplication", () => {
	test("collects workspaces whose root chats live in a project folder", () => {
		const ids = organizedWorkspaceIdsFromSessions([
			[
				{
					scopeId: "ws-in-folder",
					projectId: "folder-1",
					parentSessionId: null,
					sessionKind: "dialog",
					relationType: "root",
				},
				{
					scopeId: "ws-archived",
					projectId: "folder-1",
					parentSessionId: null,
					sessionKind: "dialog",
					relationType: "archive",
				},
				{
					scopeId: "ws-nested",
					projectId: null,
					parentSessionId: "parent",
					sessionKind: "dialog",
					relationType: "subagent",
				},
			],
		]);
		expect([...ids].sort()).toEqual(["ws-in-folder", "ws-nested"]);
	});

	test("hides workspace rows already rendered under a project folder", () => {
		const rows = [
			{ id: "ws-standalone", projectId: null },
			{ id: "ws-in-folder", projectId: null },
			{ id: "ws-host", projectId: "repo-project" },
		];
		expect(
			filterStandaloneSessionRows(rows, new Set(["ws-in-folder"])),
		).toEqual([
			{ id: "ws-standalone", projectId: null },
			{ id: "ws-host", projectId: "repo-project" },
		]);
	});
});
