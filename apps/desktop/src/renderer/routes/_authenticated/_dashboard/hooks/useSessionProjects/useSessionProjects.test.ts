import { describe, expect, test } from "bun:test";
import { startChatSessionOpen } from "./useSessionProjects";

describe("startChatSessionOpen", () => {
	test("starts opening the pane in parallel without waiting for navigation to finish", async () => {
		const calls: string[] = [];
		let finishNavigation!: () => void;
		const navigation = new Promise<void>((resolve) => {
			finishNavigation = resolve;
		});
		let tabOpened = false;

		const pending = startChatSessionOpen({
			navigate: () => {
				calls.push("navigate");
				return navigation;
			},
			openTab: async () => {
				calls.push("openTab");
				tabOpened = true;
			},
		});

		await Promise.resolve();
		expect(calls).toEqual(["navigate", "openTab"]);
		expect(tabOpened).toBe(true);
		finishNavigation();
		await pending;
	});
});
