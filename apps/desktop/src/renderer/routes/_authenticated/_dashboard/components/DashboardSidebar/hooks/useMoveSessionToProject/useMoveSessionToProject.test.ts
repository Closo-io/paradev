import { describe, expect, test } from "bun:test";
import { pickRootChatSession } from "./useMoveSessionToProject";

describe("pickRootChatSession", () => {
	test("picks the non-archived root dialog over subagents and archives", () => {
		expect(
			pickRootChatSession([
				{
					sessionId: "sub",
					parentSessionId: "root",
					sessionKind: "dialog",
					relationType: "subagent",
				},
				{
					sessionId: "archived",
					parentSessionId: null,
					sessionKind: "dialog",
					relationType: "archive",
				},
				{
					sessionId: "root",
					parentSessionId: null,
					sessionKind: "dialog",
					relationType: "root",
				},
			])?.sessionId,
		).toBe("root");
	});
});
