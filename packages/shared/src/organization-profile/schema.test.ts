import { describe, expect, test } from "bun:test";
import { CLOSO_DEFAULT_PROFILE } from "./closo-seed";
import {
	organizationProfileUpdateSchema,
	resolveOrganizationProfile,
} from "./schema";

describe("organizationProfileDataSchema", () => {
	test("the Closo seed validates and carries light/dark themes, Atlas, and plugins", () => {
		expect(CLOSO_DEFAULT_PROFILE.themes.light?.id).toBe("closo-light");
		expect(CLOSO_DEFAULT_PROFILE.themes.dark?.id).toBe("closo-dark");
		expect(CLOSO_DEFAULT_PROFILE.tabs).toEqual([
			expect.objectContaining({
				id: "atlas",
				kind: "url",
				url: "https://atlas.closo.io/",
			}),
		]);
		expect(CLOSO_DEFAULT_PROFILE.featuredPlugins).toEqual([
			{ name: "closo-core", recommendedScope: "global" },
			{ name: "closo-openproject", recommendedScope: "project" },
			{ name: "org-artifacts", recommendedScope: "global" },
		]);
	});

	test("resolveOrganizationProfile fills missing fields with empty defaults", () => {
		expect(resolveOrganizationProfile(null)).toEqual({
			themes: {},
			tabs: [],
			featuredPlugins: [],
			automationTemplates: [],
		});
	});

	test("rejects a url tab without a url and an invalid theme", () => {
		expect(() =>
			organizationProfileUpdateSchema.parse({
				tabs: [{ id: "docs", title: "Docs", kind: "url" }],
			}),
		).toThrow();
		expect(() =>
			organizationProfileUpdateSchema.parse({
				themes: { light: { id: "bad", name: "Bad", type: "light", ui: {} } },
			}),
		).toThrow();
	});
});
