import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { SessionProjectDashboardSkeleton } from "./SessionProjectDashboardSkeleton";

afterEach(cleanup);

test("renders one unified project dashboard skeleton", () => {
	render(<SessionProjectDashboardSkeleton />);
	expect(screen.getByRole("status", { name: "Loading project…" })).toBeTruthy();
	expect(document.querySelectorAll(".animate-spin")).toHaveLength(0);
});
