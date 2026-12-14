import { expect, test } from "bun:test";
import { sessionInfoPaneData } from "./sessionInfoPaneData";

test("records the model, effort and mode the session runs on, so a resume restarts on them", () => {
	expect(
		sessionInfoPaneData(
			{
				terminalId: "t",
				sessionId: "s",
				agent: { id: "claude" },
				chatModelId: "launched-with",
			},
			{ modelId: "switched-to", effortId: "high", modeId: "bypassPermissions" },
		),
	).toMatchObject({
		chatModelId: "switched-to",
		chatEffortId: "high",
		chatModeId: "bypassPermissions",
	});
});

test("returns null when nothing changed", () => {
	expect(
		sessionInfoPaneData(
			{
				terminalId: "t",
				sessionId: "s",
				chatTitle: "Title",
				chatModeId: "bypassPermissions",
			},
			{ title: "Title", modeId: "bypassPermissions" },
		),
	).toBeNull();
});

test("replaces the agent label a chat was launched with by the session's generated title", () => {
	expect(
		sessionInfoPaneData(
			{
				terminalId: "t",
				sessionId: null,
				agent: { id: "claude" },
				chatTitle: "Claude",
			},
			{ title: "Fix the build" },
		),
	).toMatchObject({ chatTitle: "Fix the build" });
});

test("keeps the saved session title when a live ACP session_info_update arrives with another title", () => {
	expect(
		sessionInfoPaneData(
			{
				terminalId: "t",
				sessionId: "s1",
				agent: { id: "claude" },
				chatTitle: "Руководитель — Closo",
			},
			{ title: "тест" },
		),
	).toBeNull();
});

test("reporting the same binding twice does not write back to the pane", () => {
	const pane = {
		terminalId: "t",
		sessionId: "s",
		agent: { id: "kimi", sessionId: "native" },
	};
	expect(sessionInfoPaneData(pane, { harnessSessionId: "native" })).toBeNull();
	expect(
		sessionInfoPaneData(pane, { harnessSessionId: "changed" })?.agent
			?.sessionId,
	).toBe("changed");
});
