import { describe, expect, test } from "bun:test";
import {
	combinedWorkspaceBranch,
	combinedWorkspaceName,
	combineTaskPrompt,
} from "./combineTasks";

const tasks = [
	{
		slug: "OP-142",
		title: "Fix login redirect",
		description: "Users land on /404",
		branch: "OP-142-fix-login-redirect",
	},
	{
		slug: "OP-150",
		title: "Add kanban filters",
		description: "",
	},
];

describe("combineTasks", () => {
	test("combines tasks under one header", () => {
		const prompt = combineTaskPrompt(
			tasks,
			"Complete the following OpenProject tasks in this workspace:",
		);
		expect(prompt).toContain("Complete the following OpenProject tasks");
		expect(prompt).toContain("1. Fix login redirect\nUsers land on /404");
		expect(prompt).toContain("2. Add kanban filters");
	});

	test("truncates the combined prompt to the limit without cutting the header", () => {
		const prompt = combineTaskPrompt(
			[{ slug: "OP-1", title: "Long", description: "x".repeat(30_000) }],
			"Header",
			500,
		);
		expect(prompt.length).toBeLessThanOrEqual(500);
		expect(prompt.startsWith("Header\n\n1. Long\n")).toBe(true);
		expect(prompt.endsWith("…")).toBe(true);
	});

	test("builds a single workspace name and branch from the batch", () => {
		expect(combinedWorkspaceName(tasks)).toBe("Fix login redirect (+1)");
		expect(combinedWorkspaceBranch(tasks)).toBe("OP-142-fix-login-redirect");
		expect(
			combinedWorkspaceBranch([
				{ slug: "OP-142", title: "A" },
				{ slug: "OP-150", title: "B" },
			]),
		).toBe("op-batch-142-150");
	});
});
