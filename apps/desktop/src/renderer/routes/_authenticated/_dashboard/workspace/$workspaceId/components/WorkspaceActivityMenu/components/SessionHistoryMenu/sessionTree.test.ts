import { describe, expect, test } from "bun:test";
import {
	buildSessionTree,
	paginateSessionChildren,
	SESSION_CHILDREN_PAGE_SIZE,
} from "./sessionTree";

function session(
	sessionId: string,
	parentSessionId: string | null,
	updatedAt = 1,
) {
	return { sessionId, parentSessionId, updatedAt };
}

describe("buildSessionTree", () => {
	test("nests subagents and workflow sessions under their parents, newest first", () => {
		const roots = buildSessionTree([
			session("root", null, 5),
			session("child", "root", 2),
			session("workflow", "child", 3),
			session("second-root", null, 4),
			session("newer-child", "root", 6),
		]);

		expect(roots.map((root) => root.sessionId)).toEqual([
			"root",
			"second-root",
		]);
		expect(roots[0]?.children.map((child) => child.sessionId)).toEqual([
			"newer-child",
			"child",
		]);
		expect(roots[0]?.children[1]?.children[0]?.sessionId).toBe("workflow");
	});

	test("deduplicates native roots by picking the newest and remaps their children", () => {
		const roots = buildSessionTree([
			{ ...session("root-old", null), harnessSessionId: "native-1" },
			{ ...session("root-new", null, 2), harnessSessionId: "native-1" },
			{
				...session("child", "root-old", 3),
				sourceSessionId: "native-1",
				sourceAgentId: "agent-1",
			},
		]);

		expect(roots).toHaveLength(1);
		expect(roots[0]?.sessionId).toBe("root-new");
		expect(roots[0]?.children[0]?.sessionId).toBe("child");
	});

	test("keeps the named open epoch under its real parent and preserves children of older epochs", () => {
		const roots = buildSessionTree([
			{ ...session("p", null, 1), title: "Инфра" },
			{ ...session("epoch-a", null, 1), harnessSessionId: "native-1" },
			{
				...session("epoch-closed", null, 9),
				harnessSessionId: "native-1",
				closedByUser: true,
			},
			{
				...session("epoch-b", "p", 3),
				harnessSessionId: "native-1",
				relationType: "continuation",
				title: "Temporal: переход",
			},
			{
				...session("child", "epoch-a", 2),
				relationType: "subagent",
				title: "Инфра: сервер выкладок",
			},
		]);

		expect(roots.map((r) => r.sessionId)).toEqual(["p"]);
		const named = roots[0]?.children[0];
		expect(named).toMatchObject({
			sessionId: "epoch-b",
			title: "Temporal: переход",
			relationType: "continuation",
		});
		expect(named?.children.map((c) => c.sessionId)).toEqual(["child"]);
	});

	test("walks through an older epoch that points at a newer epoch of the same native session", () => {
		const roots = buildSessionTree([
			{
				...session("epoch-a", "epoch-b", 1),
				harnessSessionId: "native-1",
			},
			{
				...session("epoch-b", null, 2),
				harnessSessionId: "native-1",
				relationType: "continuation",
				title: "Настоящее название",
			},
		]);

		expect(roots).toHaveLength(1);
		expect(roots[0]).toMatchObject({
			sessionId: "epoch-b",
			parentSessionId: null,
			title: "Настоящее название",
		});
	});

	test("prefers a newer active epoch over an archived one, but keeps a fully archived session archived", () => {
		const active = buildSessionTree([
			{
				...session("old-arch", null, 1),
				harnessSessionId: "native-1",
				relationType: "archive",
				closedByUser: true,
			},
			{
				...session("resumed", null, 5),
				harnessSessionId: "native-1",
				relationType: "root",
			},
		]);
		expect(active[0]).toMatchObject({
			sessionId: "resumed",
			relationType: "root",
		});

		const archived = buildSessionTree([
			{ ...session("old-open", null, 1), harnessSessionId: "native-2" },
			{
				...session("arch", null, 5),
				harnessSessionId: "native-2",
				relationType: "archive",
				closedByUser: true,
			},
		]);
		expect(archived[0]).toMatchObject({
			sessionId: "arch",
			relationType: "archive",
		});
	});

	test("keeps unresolved parents and cycles at the root", () => {
		const roots = buildSessionTree([
			session("orphan", "missing"),
			session("a", "b"),
			session("b", "a"),
			session("self", "self"),
		]);

		expect(roots.map((root) => root.sessionId).sort()).toEqual([
			"a",
			"b",
			"orphan",
			"self",
		]);
	});
});

describe("paginateSessionChildren", () => {
	const children = Array.from({ length: 25 }, (_, index) => `child-${index}`);

	test("shows the first 10 children by default and reports the remainder", () => {
		const page = paginateSessionChildren(children, 0);
		expect(SESSION_CHILDREN_PAGE_SIZE).toBe(10);
		expect(page.items).toHaveLength(10);
		expect(page.items[0]).toBe("child-0");
		expect(page.remaining).toBe(15);
	});

	test("grows by 10 and stops at the end of the list", () => {
		const second = paginateSessionChildren(children, 10 + 10);
		expect(second.items).toHaveLength(20);
		expect(second.remaining).toBe(5);

		const last = paginateSessionChildren(children, 30);
		expect(last.items).toHaveLength(25);
		expect(last.remaining).toBe(0);
	});

	test("handles fewer children than one page", () => {
		const page = paginateSessionChildren(["only"], 10);
		expect(page.items).toEqual(["only"]);
		expect(page.remaining).toBe(0);
	});
});
