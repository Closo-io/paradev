import { describe, expect, test } from "bun:test";
import { computeOrgActivityBadge, organizationIdsFromRows } from "./activity";
import {
	APPZ_BRAND_LOGO,
	CLOSO_BRAND_LOGO,
	LEGACY_BRAND_LOGOS,
	shouldSeedBrandLogo,
} from "./brand-logos";
import {
	credentialProfileToEnv,
	maskCredentialSecret,
	selectCredentialProfileForLaunch,
} from "./credentials";

describe("computeOrgActivityBadge", () => {
	test("counts running and waiting sessions and surfaces the first attention target", () => {
		const badge = computeOrgActivityBadge([
			{ sessionId: "s1", status: "running" },
			{ sessionId: "s2", status: "waiting" },
			{ sessionId: "s3", status: "completed" },
			{
				sessionId: "lead-1",
				status: "idle",
				sessionKind: "project_lead",
				hasUnread: true,
			},
		]);
		expect(badge.running).toBe(1);
		expect(badge.needsInput).toBe(1);
		expect(badge.attention).toBe(true);
		expect(badge.firstAttentionSessionId).toBe("s2");
	});

	test("an unread project lead triggers attention without inflating running", () => {
		const badge = computeOrgActivityBadge([
			{
				sessionId: "lead-9",
				status: "stopped",
				sessionKind: "project_lead",
				hasUnread: true,
			},
		]);
		expect(badge).toEqual({
			running: 0,
			needsInput: 0,
			attention: true,
			firstAttentionSessionId: "lead-9",
			completed: 0,
			firstCompletedSessionId: null,
		});
	});

	test("counts unread completed sessions separately from running and waiting", () => {
		const badge = computeOrgActivityBadge([
			{ sessionId: "s1", status: "idle", unreadCompleted: true },
			{ sessionId: "s2", status: "idle", unreadCompleted: true },
			{ sessionId: "s3", status: "running" },
		]);
		expect(badge.running).toBe(1);
		expect(badge.needsInput).toBe(0);
		expect(badge.completed).toBe(2);
		expect(badge.firstCompletedSessionId).toBe("s1");
	});

	test("organizationIdsFromRows drops rows from other companies", () => {
		const rows = [
			{ id: 1, organizationId: "closo" },
			{ id: 2, organizationId: "personal" },
		];
		expect(organizationIdsFromRows(rows, "closo").map((r) => r.id)).toEqual([
			1,
		]);
		expect(organizationIdsFromRows(rows, null)).toEqual([]);
	});
});

describe("shouldSeedBrandLogo", () => {
	test("upgrades missing and legacy built-in logos while keeping custom uploads", () => {
		const legacyCloso = CLOSO_BRAND_LOGO.replace(
			encodeURIComponent('fill="#7C3AED"'),
			encodeURIComponent('fill="#5865F2"'),
		);
		expect(LEGACY_BRAND_LOGOS.has(legacyCloso)).toBe(true);
		expect(LEGACY_BRAND_LOGOS.size).toBe(2);
		expect(shouldSeedBrandLogo(null, APPZ_BRAND_LOGO)).toBe(true);
		expect(shouldSeedBrandLogo("", APPZ_BRAND_LOGO)).toBe(true);
		expect(shouldSeedBrandLogo(legacyCloso, CLOSO_BRAND_LOGO)).toBe(true);
		expect(
			[...LEGACY_BRAND_LOGOS].some((logo) => logo.includes("36.346")),
		).toBe(true);
		expect(shouldSeedBrandLogo(APPZ_BRAND_LOGO, APPZ_BRAND_LOGO)).toBe(false);
		expect(
			shouldSeedBrandLogo("https://example.com/custom.png", APPZ_BRAND_LOGO),
		).toBe(false);
	});
});

describe("credential profiles", () => {
	const profiles = [
		{
			id: "sess",
			harness: "kimi",
			scope: "shared" as const,
			organizationIds: ["closo"],
		},
		{
			id: "proj",
			harness: "kimi",
			scope: "shared" as const,
			organizationIds: ["closo"],
		},
		{
			id: "org",
			harness: "kimi",
			scope: "shared" as const,
			organizationIds: ["closo", "allpaypayz"],
		},
		{
			id: "pers",
			harness: "kimi",
			ownerUserId: "u1",
			scope: "personal" as const,
			organizationIds: [],
		},
		{
			id: "other",
			harness: "kimi",
			ownerUserId: "u2",
			scope: "personal" as const,
			organizationIds: [],
		},
	];

	test("resolves in priority order: session → project → org → personal default → local", () => {
		const base = {
			harness: "kimi",
			organizationId: "closo",
			userId: "u1",
			profiles,
		};
		expect(
			selectCredentialProfileForLaunch({
				...base,
				sessionProfileId: "sess",
				projectProfileId: "proj",
				orgBindingProfileId: "org",
				personalDefaultProfileId: "pers",
			}),
		).toEqual({ profileId: "sess", source: "session" });
		expect(
			selectCredentialProfileForLaunch({
				...base,
				projectProfileId: "proj",
				orgBindingProfileId: "org",
				personalDefaultProfileId: "pers",
			}),
		).toEqual({ profileId: "proj", source: "project" });
		expect(
			selectCredentialProfileForLaunch({
				...base,
				orgBindingProfileId: "org",
				personalDefaultProfileId: "pers",
			}),
		).toEqual({ profileId: "org", source: "organization" });
		expect(
			selectCredentialProfileForLaunch({
				...base,
				personalDefaultProfileId: "pers",
			}),
		).toEqual({ profileId: "pers", source: "personal_default" });
		expect(selectCredentialProfileForLaunch(base)).toEqual({
			profileId: null,
			source: "local",
		});
	});

	test("rejects another user's personal key or an unassigned shared profile", () => {
		const result = selectCredentialProfileForLaunch({
			harness: "kimi",
			organizationId: "closo",
			userId: "u1",
			sessionProfileId: "other",
			orgBindingProfileId: "org",
			profiles,
		});
		expect(result).toEqual({ profileId: "org", source: "organization" });
	});

	test("maps Kimi profile to env and masks secrets", () => {
		expect(maskCredentialSecret("sk-1234567890abcd")).toBe("sk-...abcd");
		expect(
			credentialProfileToEnv({
				harness: "kimi",
				kind: "api_key",
				secret: "sk-test-key",
				baseUrl: "https://api.kimi.com",
				defaultModel: "kimi-k2",
			}),
		).toEqual({
			KIMI_API_KEY: "sk-test-key",
			KIMI_BASE_URL: "https://api.kimi.com",
			KIMI_MODEL: "kimi-k2",
		});
	});
});
