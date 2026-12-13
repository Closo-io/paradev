import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { StoppedChatBanner, stoppedBannerKind } from "./StoppedChatBanner";

afterEach(cleanup);

describe("StoppedChatBanner", () => {
	test("shows the calm host-restart banner when the user did not stop the chat", () => {
		const kind = stoppedBannerKind({
			continuedInTerminal: false,
			closedByUser: false,
		});
		const view = render(
			<StoppedChatBanner
				kind={kind}
				onNewChat={() => {}}
				onResume={() => {}}
			/>,
		);
		expect(kind).toBe("host_restarted");
		expect(view.container.textContent).toContain("The host was restarted");
		expect(view.getByText("Continue")).toBeTruthy();
		expect(
			view.queryByText("This chat was stopped. You can read the full history."),
		).toBeNull();
	});

	test("keeps the stopped banner when the user explicitly stopped the chat", () => {
		const kind = stoppedBannerKind({
			continuedInTerminal: false,
			closedByUser: true,
		});
		const view = render(
			<StoppedChatBanner
				kind={kind}
				onNewChat={() => {}}
				onResume={() => {}}
			/>,
		);
		expect(kind).toBe("user_stopped");
		expect(view.container.textContent).toContain("This chat was stopped");
		expect(view.getByText("Resume")).toBeTruthy();
	});

	test("offers Start and honest copy when the chat has no saved history", () => {
		const view = render(
			<StoppedChatBanner
				kind="host_restarted"
				hasHistory={false}
				onNewChat={() => {}}
				onResume={() => {}}
			/>,
		);
		expect(view.container.textContent?.includes("No saved messages yet")).toBe(
			true,
		);
		expect(view.getByText("Start")).toBeTruthy();
		expect(view.queryByText("Continue")).toBeNull();
	});
});
