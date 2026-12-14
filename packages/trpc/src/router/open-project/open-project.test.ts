import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import * as dbUtils from "@superset/db/utils";
import { open } from "@superset/shared/secret-box";
import { stub } from "../../../test/stub";
import type { OpenProjectClient } from "./client";
import { draftOpenProjectComment } from "./draft";
import {
	createOpenProjectRouter,
	openProjectTokenAad,
	provisionClosoOpenProjectConfig,
} from "./open-project";

const ORG = "11111111-0000-4000-8000-000000000000";

let role = "member";
let stored: Record<string, unknown> | undefined;
const fakeClient: OpenProjectClient = {
	listProjects: async () => [],
	listWorkPackages: async () => ({ items: [], total: 0, hasMore: false }),
	getWorkPackage: async (id) => ({
		id,
		key: `OP-${id}`,
		subject: "Fix login",
		description: "Details",
		status: { id: 1, name: "New", isClosed: false },
		project: { id: 1, name: "Core" },
		assignee: null,
		url: `https://op.closo.io/work_packages/${id}`,
		updatedAt: null,
	}),
	addWorkPackageComment: async (id) => ({ id }),
};

stub(dbUtils, {
	findOrgMembership: async ({ organizationId }: { organizationId: string }) =>
		organizationId === ORG ? { role, organizationId, userId: "user-1" } : null,
});

stub(db, {
	query: {
		organizationOpenProjectConfigs: {
			findFirst: async () => stored,
		},
	},
	insert: () => ({
		values: (values: Record<string, unknown>) => ({
			onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => ({
				returning: async () => {
					stored = { ...stored, ...values, ...set };
					return [stored];
				},
			}),
			onConflictDoNothing: async () => {
				stored = stored ?? values;
			},
		}),
	}),
});

const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");
const caller = createCallerFactory(
	createTRPCRouter({
		openProject: createOpenProjectRouter({
			clientFactory: () => fakeClient,
		}),
	}),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "me@closo.io" },
			session: { activeOrganizationId: ORG },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

beforeEach(() => {
	process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
	role = "member";
	stored = undefined;
});

describe("provisionClosoOpenProjectConfig", () => {
	test("provisions a sealed api_key config once and never overwrites an existing row", async () => {
		expect(await provisionClosoOpenProjectConfig(ORG)).toBe(false);
		expect(
			await provisionClosoOpenProjectConfig(ORG, "user-1", {
				baseUrl: "https://op.closo.io/",
				apiToken: "env-op-token",
			}),
		).toBe(true);
		expect(stored?.baseUrl).toBe("https://op.closo.io");
		expect(stored?.authType).toBe("api_key");
		expect(stored?.prTitleTemplate).toBe("{task}: {description} ({env})");
		expect(
			open(String(stored?.encryptedApiToken), openProjectTokenAad(ORG)),
		).toBe("env-op-token");

		const sealed = stored?.encryptedApiToken;
		expect(
			await provisionClosoOpenProjectConfig(ORG, undefined, {
				baseUrl: "https://op.closo.io",
				apiToken: "rotated-token",
			}),
		).toBe(false);
		expect(stored?.encryptedApiToken).toBe(sealed);
	});
});

describe("openProject router", () => {
	test("seals the token on update, hides it in getConfig, and keeps it when omitted", async () => {
		role = "admin";
		const saved = await caller.openProject.updateConfig({
			baseUrl: "https://op.closo.io/",
			authType: "api_key",
			apiToken: "op-secret-token",
			requireTaskLink: true,
			prTitleTemplate: "{task}: {description} ({env})",
			requireTaskComment: false,
		});
		expect(saved).toEqual({
			baseUrl: "https://op.closo.io",
			authType: "api_key",
			requireTaskLink: true,
			prTitleTemplate: "{task}: {description} ({env})",
			requireTaskComment: false,
			hasToken: true,
		});
		expect(stored?.encryptedApiToken).not.toBe("op-secret-token");
		expect(
			open(String(stored?.encryptedApiToken), openProjectTokenAad(ORG)),
		).toBe("op-secret-token");

		const ciphertext = stored?.encryptedApiToken;
		await caller.openProject.updateConfig({
			baseUrl: "https://op.closo.io",
			authType: "api_key",
			requireTaskLink: true,
			prTitleTemplate: "{task}: {description}",
			requireTaskComment: true,
		});
		expect(stored?.encryptedApiToken).toBe(ciphertext);
		expect(stored?.requireTaskComment).toBe(true);

		const read = await caller.openProject.getConfig();
		expect(read.config?.hasToken).toBe(true);
		expect(JSON.stringify(read)).not.toContain("encryptedApiToken");
	});

	test("rejects a member trying to update the config", async () => {
		await expect(
			caller.openProject.updateConfig({
				baseUrl: "https://op.closo.io",
				authType: "oidc",
				requireTaskLink: false,
				requireTaskComment: false,
			}),
		).rejects.toThrow(/Admin access required/);
	});

	test("enforces PR task link, template, and comment on the server", async () => {
		role = "admin";
		await caller.openProject.updateConfig({
			baseUrl: "https://op.closo.io",
			authType: "api_key",
			apiToken: "tok",
			requireTaskLink: true,
			prTitleTemplate: "{task}: {description} ({env})",
			requireTaskComment: true,
		});

		await expect(
			caller.openProject.validatePr({
				title: "Fix login",
				branch: "fix-login",
				openProjectComment: "Done",
			}),
		).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

		await expect(
			caller.openProject.validatePr({
				title: "Fix login OP-142",
				branch: "OP-142-fix-login",
				openProjectComment: "Done",
			}),
		).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

		await expect(
			caller.openProject.validatePr({
				title: "OP-142: fix-login (main)",
				branch: "OP-142-fix-login",
			}),
		).rejects.toMatchObject({
			code: "PRECONDITION_FAILED",
			message: expect.stringContaining("OpenProject comment is required"),
		});

		expect(
			await caller.openProject.validatePr({
				title: "OP-142: fix-login (main)",
				branch: "OP-142-fix-login",
				openProjectComment: "Implemented redirect fix.",
			}),
		).toEqual({ ok: true, taskId: 142 });
	});

	test("draftComment returns a draft without posting a comment", async () => {
		const draft = await draftOpenProjectComment(
			{
				taskId: 142,
				prTitle: "OP-142: fix-login (main)",
				files: ["src/auth.ts"],
			},
			{ generate: async () => null },
		);
		expect(draft.source).toBe("fallback");
		expect(draft.text).toContain("OP-142");

		const modelDraft = await draftOpenProjectComment(
			{ taskId: 142, prTitle: "OP-142: fix-login" },
			{ generate: async () => "Fixed the redirect loop on the login page." },
		);
		expect(modelDraft).toEqual({
			text: "Fixed the redirect loop on the login page.",
			source: "model",
		});
	});
});
