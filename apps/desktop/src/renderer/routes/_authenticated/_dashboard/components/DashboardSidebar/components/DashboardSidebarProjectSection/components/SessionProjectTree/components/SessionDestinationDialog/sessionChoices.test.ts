import { expect, test } from "bun:test";
import { sessionChoices } from "./sessionChoices";

const node = (sessionId: string) => ({
	sessionId,
	relationType: "root",
	sessionKind: "dialog",
	children: [],
});
const roots = [
	{ ...node("a"), children: [{ ...node("b"), children: [node("c")] }] },
	node("d"),
	{ ...node("old"), relationType: "archive" },
	{ ...node("lead"), sessionKind: "project_lead" },
];
test("parent targets exclude self and descendants, retaining their paths", () => {
	const rows = sessionChoices(roots, "b", false);
	expect(rows.filter((r) => !r.invalid).map((r) => r.row.sessionId)).toEqual([
		"a",
		"d",
	]);
	expect(rows[2].parents.map((r) => r.sessionId)).toEqual(["a", "b"]);
});
test("attaching an existing chat cannot move an ancestor below its own child", () => {
	expect(
		sessionChoices(roots, "b", true)
			.filter((r) => !r.invalid)
			.map((r) => r.row.sessionId),
	).toEqual(["c", "d"]);
});
