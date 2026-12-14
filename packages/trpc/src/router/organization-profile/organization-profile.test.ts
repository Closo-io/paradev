import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { organizationProfiles } from "@superset/db/schema";
import * as dbUtils from "@superset/db/utils";
import {
	APPZ_DEFAULT_PROFILE,
	CLOSO_DEFAULT_PROFILE,
	INTEGRA_DEFAULT_PROFILE,
} from "@superset/shared/organization-profile";
import { stub } from "../../../test/stub";
import * as realtime from "../../lib/realtime";

const ORG = "11111111-0000-4000-8000-000000000000";

let role = "member";
let slug = "acme";
let stored: Record<string, unknown> | undefined;

stub(dbUtils, {
	findOrgMembership: async ({ organizationId }: { organizationId: string }) =>
		organizationId === ORG ? { role, organizationId, userId: "user-1" } : null,
});

stub(realtime, { nudge: () => {} });

stub(db, {
	query: {
		organizationProfiles: {
			findFirst: async () => stored,
		},
		organizations: {
			findFirst: async () => ({ slug }),
		},
	},
	insert: () => ({
		values: (values: Record<string, unknown>) => ({
			onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => ({
				returning: async () => {
					if (values.artifactDomain === "taken.example.com") {
						throw Object.assign(new Error("duplicate key"), { code: "23505" });
					}
					stored = { ...stored, ...values, ...set };
					return [stored];
				},
			}),
		}),
	}),
});

const { organizationProfileRouter } = await import("./organization-profile");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const callerFor = (organizationId: string | null = ORG) =>
	createCallerFactory(
		createTRPCRouter({ organizationProfile: organizationProfileRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: "user-1", email: "me@closo.io" },
				session: { activeOrganizationId: organizationId },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);

beforeEach(() => {
	role = "member";
	slug = "acme";
	stored = undefined;
});

describe("organizationProfile", () => {
	test("returns null for an unconfigured organization and canEdit=false for a member", async () => {
		const result = await callerFor().organizationProfile.get();
		expect(result).toEqual({ profile: null, canEdit: false });
	});

	test("serves the Closo seed with the default artifact domain for slug=closo", async () => {
		slug = "closo";
		const result = await callerFor().organizationProfile.get();
		expect(result.profile).toEqual({
			...CLOSO_DEFAULT_PROFILE,
			artifactDomain: "artifacts.closo.io",
		});
		expect(result.profile?.tabs[0]?.id).toBe("atlas");
	});

	test("only upgrades the default Atlas placeholder for Closo", async () => {
		slug = "closo";
		const old = {
			id: "atlas",
			title: "Atlas",
			kind: "placeholder",
			placeholderDescription: "Coming Soon",
		};
		stored = { ...CLOSO_DEFAULT_PROFILE, tabs: [old] };
		expect(
			(await callerFor().organizationProfile.get()).profile?.tabs[0]?.url,
		).toBe("https://atlas.closo.io/");
		stored = {
			...CLOSO_DEFAULT_PROFILE,
			tabs: [{ ...old, kind: "url", url: "https://example.org/wiki" }],
		};
		expect(
			(await callerFor().organizationProfile.get()).profile?.tabs[0]?.url,
		).toBe("https://example.org/wiki");
		slug = "acme";
		stored = { ...CLOSO_DEFAULT_PROFILE, tabs: [old] };
		expect(
			(await callerFor().organizationProfile.get()).profile?.tabs[0]?.kind,
		).toBe("placeholder");
	});
	test("serves the Appz and Integra seeds for default company slugs", async () => {
		slug = "allpaypayz";
		expect((await callerFor().organizationProfile.get()).profile).toEqual(
			APPZ_DEFAULT_PROFILE,
		);
		slug = "ai-integra";
		expect((await callerFor().organizationProfile.get()).profile).toEqual(
			INTEGRA_DEFAULT_PROFILE,
		);
	});

	test("a member cannot update the profile", async () => {
		await expect(
			callerFor().organizationProfile.update({
				tabs: [{ id: "atlas", title: "Atlas", kind: "placeholder" }],
			}),
		).rejects.toThrow(/Admin access required/);
		expect(stored).toBeUndefined();
	});

	test("an admin can partially update the profile without losing other fields", async () => {
		role = "admin";
		await callerFor().organizationProfile.update({
			featuredPlugins: [{ name: "closo-core", recommendedScope: "global" }],
		});
		const updated = await callerFor().organizationProfile.update({
			tabs: [{ id: "atlas", title: "Atlas", kind: "placeholder" }],
		});
		expect(updated.canEdit).toBe(true);
		expect(updated.profile.tabs).toHaveLength(1);
		expect(updated.profile.featuredPlugins).toEqual([
			{ name: "closo-core", recommendedScope: "global" },
		]);
		expect(stored?.organizationId).toBe(ORG);
	});

	test("a partial update on an unmaterialized Closo org keeps the seed themes", async () => {
		role = "admin";
		slug = "closo";
		const updated = await callerFor().organizationProfile.update({
			tabs: [{ id: "atlas", title: "Atlas 2", kind: "placeholder" }],
		});
		expect(updated.profile.themes).toEqual(CLOSO_DEFAULT_PROFILE.themes);
		expect(updated.profile.featuredPlugins).toEqual(
			CLOSO_DEFAULT_PROFILE.featuredPlugins,
		);
		expect(updated.profile.tabs[0]?.title).toBe("Atlas 2");
	});

	test("saves a normalized artifact domain and reports a taken domain as CONFLICT", async () => {
		role = "admin";
		const saved = await callerFor().organizationProfile.update({
			artifactDomain: "Artifacts.Closo.IO.",
		});
		expect(saved.profile.artifactDomain).toBe("artifacts.closo.io");

		await expect(
			callerFor().organizationProfile.update({
				artifactDomain: "taken.example.com",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("rejects a caller with no active organization", async () => {
		role = "admin";
		await expect(
			callerFor(null).organizationProfile.update({ tabs: [] }),
		).rejects.toThrow();
	});

	test("organizationProfiles table is the one stubbed", () => {
		expect(organizationProfiles.organizationId.name).toBe("organization_id");
	});
});
