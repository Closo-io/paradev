import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import {
	credentialProfileOrganizations,
	credentialProfiles,
	members,
	organizationHarnessBindings,
} from "@superset/db/schema";
import * as dbUtils from "@superset/db/utils";
import { open } from "@superset/shared/secret-box";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import {
	credentialProfileAad,
	credentialProfilesRouter,
} from "./credential-profiles";

const ORG = "11111111-0000-4000-8000-000000000000";
const USER = "user-1";
const OTHER = "user-2";
const dialect = new PgDialect();
const paramsOf = (condition: unknown) =>
	condition ? dialect.sqlToQuery(condition as never).params.map(String) : [];

let profileRows: Array<Record<string, unknown>> = [];
let orgLinks: Array<{ profileId: string; organizationId: string }> = [];
let bindings: Array<{
	organizationId: string;
	harness: string;
	credentialProfileId: string;
}> = [];

stub(dbUtils, {
	findOrgMembership: async ({
		organizationId,
		userId,
	}: {
		organizationId: string;
		userId: string;
	}) =>
		organizationId === ORG && (userId === USER || userId === OTHER)
			? { role: "member", organizationId, userId }
			: null,
});

function matchesOrg(table: unknown, condition: unknown): boolean {
	if (table === members) return true;
	if (table === credentialProfileOrganizations) {
		const params = paramsOf(condition);
		return orgLinks.some((link) => params.includes(link.profileId));
	}
	return true;
}

stub(db, {
	select: (columns?: Record<string, unknown>) => ({
		from: (table: unknown) => {
			const resolveRows = () => {
				if (table === members) return [{ organizationId: ORG }];
				if (table === credentialProfiles) return profileRows;
				if (table === credentialProfileOrganizations) return orgLinks;
				if (table === organizationHarnessBindings) return bindings;
				return [];
			};
			const chain: Record<string, unknown> = {
				where: (condition: unknown) => {
					if (table === credentialProfiles) {
						const ids = paramsOf(condition);
						const filtered = profileRows.filter((row) =>
							ids.some(
								(param) => param === row.id || param === row.ownerUserId,
							),
						);
						return Object.assign(Promise.resolve(filtered), {
							limit: () => Promise.resolve(filtered),
							innerJoin: () => ({
								where: () => Promise.resolve(filtered),
							}),
						});
					}
					if (table === organizationHarnessBindings) {
						return Object.assign(Promise.resolve(bindings), {
							limit: () => Promise.resolve(bindings),
						});
					}
					if (!matchesOrg(table, condition)) return Promise.resolve([]);
					if (columns && table === credentialProfiles) {
						return {
							innerJoin: () => ({
								where: () =>
									Promise.resolve(
										profileRows.filter((row) => row.scope === "shared"),
									),
							}),
						};
					}
					return Object.assign(Promise.resolve(resolveRows()), {
						limit: () => Promise.resolve(resolveRows()),
						innerJoin: () => ({
							where: () =>
								Promise.resolve(
									profileRows.filter((row) => row.scope === "shared"),
								),
						}),
					});
				},
				innerJoin: () => chain,
				leftJoin: () => chain,
			};
			return chain;
		},
	}),
	insert: (table: unknown) => ({
		values: async (values: unknown) => {
			const list = Array.isArray(values) ? values : [values];
			if (table === credentialProfiles)
				profileRows.push(...(list as Record<string, unknown>[]));
			if (table === credentialProfileOrganizations)
				orgLinks.push(...(list as typeof orgLinks));
			if (table === organizationHarnessBindings)
				bindings.push(...(list as typeof bindings));
		},
	}),
	update: (table: unknown) => ({
		set: (patch: Record<string, unknown>) => ({
			where: async (condition: unknown) => {
				if (table === credentialProfiles) {
					const ids = paramsOf(condition);
					for (const row of profileRows) {
						if (ids.includes(String(row.id))) Object.assign(row, patch);
					}
				}
			},
		}),
	}),
	delete: (table: unknown) => ({
		where: async (condition: unknown) => {
			if (table === credentialProfileOrganizations) {
				const [id] = paramsOf(condition);
				orgLinks = orgLinks.filter((link) => link.profileId !== id);
			}
		},
	}),
});

const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

function callerFor(userId: string) {
	return createCallerFactory(
		createTRPCRouter({ credentialProfiles: credentialProfilesRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@closo.io` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);
}

beforeEach(() => {
	process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 11).toString("base64");
	profileRows = [];
	orgLinks = [];
	bindings = [];
});

describe("credentialProfiles router", () => {
	test("encrypts the Kimi secret, returns only a mask, and resolves env for launch", async () => {
		const created = await callerFor(USER).credentialProfiles.create({
			name: "Closo Kimi",
			harness: "kimi",
			kind: "api_key",
			secret: "sk-closo-super-secret-abcd",
			baseUrl: "https://api.kimi.com",
			defaultModel: "kimi-k2",
			scope: "personal",
			isDefault: true,
			organizationIds: [],
		});
		const stored = profileRows.find((row) => row.id === created.id);
		expect(stored?.encryptedApiToken).toBeUndefined();
		expect(stored?.encryptedSecret).not.toBe("sk-closo-super-secret-abcd");
		expect(
			open(String(stored?.encryptedSecret), credentialProfileAad(created.id)),
		).toBe("sk-closo-super-secret-abcd");

		const listed = await callerFor(USER).credentialProfiles.list();
		expect(listed.profiles[0]?.secretHint).toBe("sk-...abcd");
		expect(JSON.stringify(listed)).not.toContain("sk-closo-super-secret-abcd");
		expect(JSON.stringify(listed)).not.toContain("encryptedSecret");

		const resolved = await callerFor(USER).credentialProfiles.resolveForLaunch({
			harness: "kimi",
		});
		expect(resolved.source).toBe("personal_default");
		expect(resolved.env).toEqual({
			KIMI_API_KEY: "sk-closo-super-secret-abcd",
			KIMI_BASE_URL: "https://api.kimi.com",
			KIMI_MODEL: "kimi-k2",
		});
	});

	test("hides another user's personal profile and shared profiles unassigned to the org", async () => {
		await callerFor(USER).credentialProfiles.create({
			name: "Private",
			harness: "kimi",
			kind: "api_key",
			secret: "sk-private-key-1234",
			scope: "personal",
			isDefault: true,
			organizationIds: [],
		});
		const otherList = await callerFor(OTHER).credentialProfiles.list();
		expect(otherList.profiles).toEqual([]);
		const otherResolve = await callerFor(
			OTHER,
		).credentialProfiles.resolveForLaunch({
			harness: "kimi",
		});
		expect(otherResolve).toEqual({ profileId: null, source: "local", env: {} });
	});
});
