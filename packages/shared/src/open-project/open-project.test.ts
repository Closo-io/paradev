import { describe, expect, test } from "bun:test";
import { buildFallbackPrComment } from "./draft-comment";
import {
	applyPrTitleTemplate,
	evaluateOpenProjectPrPolicy,
	matchesPrTitleTemplate,
} from "./pr-policy";
import { organizationOpenProjectConfigUpdateSchema } from "./schema";
import {
	extractOpenProjectTaskRef,
	slugifyOpenProjectBranch,
} from "./task-ref";

describe("extractOpenProjectTaskRef", () => {
	test("extracts OP-<id> from branches and titles case-insensitively", () => {
		expect(extractOpenProjectTaskRef("feature/OP-142-fix-login")).toEqual({
			id: 142,
			key: "OP-142",
		});
		expect(extractOpenProjectTaskRef("op-7: Update billing")).toEqual({
			id: 7,
			key: "OP-7",
		});
		expect(extractOpenProjectTaskRef("Fix crash (#89)")).toEqual({
			id: 89,
			key: "OP-89",
		});
		expect(extractOpenProjectTaskRef("Refactor parser")).toBeNull();
		expect(extractOpenProjectTaskRef("XOP-12")).toBeNull();
	});

	test("builds an OP-<id>-<slug> branch name", () => {
		expect(slugifyOpenProjectBranch(142, "Fix login redirect!")).toBe(
			"OP-142-fix-login-redirect",
		);
		expect(slugifyOpenProjectBranch(9, "!!!")).toBe("OP-9");
	});
});

describe("prTitleTemplate", () => {
	test("renders {task}, {id}, {description}, and {env}", () => {
		expect(
			applyPrTitleTemplate("OP-{task}: {description} ({env})", {
				taskId: 142,
				description: "Fix login redirect",
				env: "main",
			}),
		).toBe("OP-142: fix-login-redirect (main)");
		expect(
			applyPrTitleTemplate("{task}: {description} ({env})", {
				taskId: 142,
				description: "Fix login",
				env: "main",
			}),
		).toBe("OP-142: fix-login (main)");
	});

	test("matches the template against the rendered title", () => {
		expect(
			matchesPrTitleTemplate(
				"{task}: {description} ({env})",
				"OP-142: fix-login (main)",
				142,
			),
		).toBe(true);
		expect(
			matchesPrTitleTemplate(
				"{task}: {description} ({env})",
				"OP-143: fix-login (main)",
				142,
			),
		).toBe(false);
		expect(
			matchesPrTitleTemplate(
				"{task}: {description} ({env})",
				"fix-login without id",
				142,
			),
		).toBe(false);
	});
});

describe("organizationOpenProjectConfigUpdateSchema", () => {
	test("requires a template containing {task} or {id} when requireTaskLink is on", () => {
		const base = {
			baseUrl: "https://op.closo.io/",
			authType: "api_key" as const,
			requireTaskComment: false,
		};
		expect(
			organizationOpenProjectConfigUpdateSchema.safeParse({
				...base,
				requireTaskLink: true,
				prTitleTemplate: null,
			}).success,
		).toBe(false);
		expect(
			organizationOpenProjectConfigUpdateSchema.safeParse({
				...base,
				requireTaskLink: true,
				prTitleTemplate: "No task placeholder",
			}).success,
		).toBe(false);
		const valid = organizationOpenProjectConfigUpdateSchema.parse({
			...base,
			requireTaskLink: true,
			prTitleTemplate: "{task}: {description}",
		});
		expect(valid.baseUrl).toBe("https://op.closo.io");
	});
});

describe("evaluateOpenProjectPrPolicy", () => {
	const policy = {
		requireTaskLink: true,
		prTitleTemplate: "{task}: {description} ({env})",
		requireTaskComment: true,
	};

	test("rejects a PR without a task link", () => {
		expect(
			evaluateOpenProjectPrPolicy(policy, {
				title: "Fix login",
				branch: "fix-login",
				openProjectComment: "Done",
			}),
		).toEqual({ ok: false, violation: "missing_task", taskId: null });
	});

	test("rejects a mismatched title template", () => {
		expect(
			evaluateOpenProjectPrPolicy(policy, {
				title: "Fix login OP-142",
				branch: "OP-142-fix-login",
				openProjectComment: "Done",
			}),
		).toEqual({ ok: false, violation: "template_mismatch", taskId: 142 });
	});

	test("rejects when the OpenProject comment is missing even if PR body exists", () => {
		expect(
			evaluateOpenProjectPrPolicy(policy, {
				title: "OP-142: fix-login (main)",
				branch: "OP-142-fix-login",
				body: "PR description is not an OP comment",
			}),
		).toEqual({ ok: false, violation: "missing_comment", taskId: 142 });
	});

	test("accepts a compliant PR and builds a fallback comment", () => {
		expect(
			evaluateOpenProjectPrPolicy(policy, {
				title: "OP-142: fix-login (main)",
				branch: "OP-142-fix-login",
				openProjectComment: "Implemented the redirect fix.",
			}),
		).toEqual({ ok: true, taskId: 142 });
		const draft = buildFallbackPrComment({
			taskId: 142,
			prTitle: "OP-142: fix-login (main)",
			prUrl: "https://github.com/org/repo/pull/10",
			branch: "OP-142-fix-login",
			baseBranch: "main",
			files: ["src/auth.ts", "src/login.tsx"],
		});
		expect(draft).toContain("OP-142");
		expect(draft).toContain("src/auth.ts");
	});
});
