import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { organizations } from "@superset/db/schema";
import {
	APPZ_BRAND_LOGO,
	CLOSO_BRAND_LOGO,
	LEGACY_BRAND_LOGOS,
} from "@superset/shared/company-workspaces";
import { stub } from "../../../test/stub";

const ORG_IDS = {
	closo: "11111111-1111-4111-8111-111111111111",
	allpaypayz: "22222222-2222-4222-8222-222222222222",
	"ai-integra": "33333333-3333-4333-8333-333333333333",
	personal: "44444444-4444-4444-8444-444444444444",
};

const LEGACY_CLOSO_LOGO = CLOSO_BRAND_LOGO.replace(
	encodeURIComponent('fill="#7C3AED"'),
	encodeURIComponent('fill="#5865F2"'),
);
const LEGACY_APPZ_LOGO = [...LEGACY_BRAND_LOGOS].find((logo) =>
	logo.includes("36.346"),
) as string;

let memberships: Array<{
	organizationId: string;
	name: string;
	slug: string;
	logo: string | null;
}> = [];
let logoUpdates: Array<{ logo: string }> = [];

stub(db, {
	select: () => ({
		from: () => ({
			innerJoin: () => ({
				where: async () => memberships,
			}),
		}),
	}),
	query: {
		organizations: {
			findFirst: async () => undefined,
		},
	},
	update: (table: unknown) => ({
		set: (patch: Record<string, unknown>) => ({
			where: async () => {
				if (table === organizations && typeof patch.logo === "string") {
					logoUpdates.push({ logo: patch.logo });
				}
			},
		}),
	}),
});

const { organizationRouter } = await import("./organization");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const caller = createCallerFactory(
	createTRPCRouter({ organization: organizationRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "me@closo.io" },
			session: { activeOrganizationId: ORG_IDS.closo },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

beforeEach(() => {
	memberships = [
		{
			organizationId: ORG_IDS.closo,
			name: "Closo",
			slug: "closo",
			logo: LEGACY_CLOSO_LOGO,
		},
		{
			organizationId: ORG_IDS.allpaypayz,
			name: "Appz",
			slug: "allpaypayz",
			logo: LEGACY_APPZ_LOGO,
		},
		{
			organizationId: ORG_IDS["ai-integra"],
			name: "Integra",
			slug: "ai-integra",
			logo: "https://example.com/custom.png",
		},
		{
			organizationId: ORG_IDS.personal,
			name: "Personal",
			slug: "personal",
			logo: null,
		},
	];
	logoUpdates = [];
});

describe("organization.seedDefaults brand logos", () => {
	test("upgrades legacy built-in logos and preserves custom uploads", async () => {
		expect(await caller.organization.seedDefaults()).toEqual({ seeded: true });
		expect(logoUpdates).toHaveLength(2);
		expect(logoUpdates.map((update) => update.logo).sort()).toEqual(
			[APPZ_BRAND_LOGO, CLOSO_BRAND_LOGO].sort(),
		);
		expect(
			logoUpdates.some(
				(update) => update.logo === "https://example.com/custom.png",
			),
		).toBe(false);
	});
});
