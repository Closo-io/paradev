import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { WorkspaceLoadingState } from "./WorkspaceLoadingState";

afterEach(cleanup);

test("renders a visible chat skeleton with a status role instead of a blank screen", () => {
	const { container } = render(<WorkspaceLoadingState />);
	expect(
		screen.getByRole("status", { name: "Loading workspace…" }),
	).toBeTruthy();
	expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(
		3,
	);
});
