import { afterEach, expect, test } from "bun:test";
import { emptySnapshot, type SessionSnapshot } from "@superset/chat/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChatHistoryState, hasMeaningfulChatHistory } from "./ChatHistoryState";

afterEach(cleanup);

const handlers = { onRetry: () => {}, onNewChat: () => {}, onStart: () => {} };

function snapshotWith(kind: string, extra: Record<string, unknown> = {}) {
	return {
		...emptySnapshot(),
		items: new Map([
			[
				"i1",
				{ turnId: "t1", item: { id: "i1", startedAtMs: 1, kind, ...extra } },
			],
		]),
	} as unknown as SessionSnapshot;
}

test("detects meaningful history and ignores empty service notices", () => {
	expect(hasMeaningfulChatHistory(undefined)).toBe(false);
	expect(hasMeaningfulChatHistory(null)).toBe(false);
	expect(hasMeaningfulChatHistory(emptySnapshot())).toBe(false);
	expect(
		hasMeaningfulChatHistory(
			snapshotWith("notice", { noticeKind: "config_change" }),
		),
	).toBe(false);
	expect(
		hasMeaningfulChatHistory(
			snapshotWith("notice", { noticeKind: "info", text: "  " }),
		),
	).toBe(false);
	expect(
		hasMeaningfulChatHistory(
			snapshotWith("user_message", { content: [{ type: "text", text: "Hi" }] }),
		),
	).toBe(true);
	expect(
		hasMeaningfulChatHistory(snapshotWith("agent_message", { text: "Hello" })),
	).toBe(true);
});

test("renders an explicit empty state for a chat with zero messages", () => {
	let started = false;
	render(
		<ChatHistoryState
			{...handlers}
			chatId="s1"
			lost={false}
			onStart={() => {
				started = true;
			}}
			snapshot={emptySnapshot()}
		/>,
	);
	expect(screen.getByText("No messages in this chat yet")).toBeTruthy();
	fireEvent.click(screen.getByText("Write a message"));
	expect(started).toBe(true);
});

test("renders a loading skeleton while history is pending and a retry state when lost", () => {
	const view = render(
		<ChatHistoryState
			{...handlers}
			chatId="s1"
			lost={false}
			snapshot={undefined}
		/>,
	);
	expect(
		screen.getByRole("status", { name: "Loading chat history…" }),
	).toBeTruthy();

	view.rerender(
		<ChatHistoryState {...handlers} chatId="s1" lost snapshot={null} />,
	);
	expect(screen.getByText("Could not load chat history")).toBeTruthy();
	expect(screen.getByText("Retry")).toBeTruthy();
});

test("the empty chat keeps its guidance without offering to open an already visible composer", () => {
	render(
		<ChatHistoryState
			{...handlers}
			chatId="s1"
			lost={false}
			onStart={undefined}
			snapshot={emptySnapshot()}
		/>,
	);
	expect(screen.getByText("No messages in this chat yet")).toBeTruthy();
	expect(screen.queryByText("Write a message")).toBeNull();
});
