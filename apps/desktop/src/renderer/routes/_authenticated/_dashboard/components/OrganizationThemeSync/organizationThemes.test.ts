import { beforeEach, describe, expect, test } from "bun:test";
import { CLOSO_DEFAULT_PROFILE } from "@superset/shared/organization-profile";
import { useThemeStore } from "renderer/stores/theme/store";
import { DEFAULT_THEME_ID } from "shared/themes";
import {
	buildOrganizationThemes,
	organizationThemeId,
	shouldApplyOrganizationPair,
	syncOrganizationThemes,
} from "./organizationThemes";

const ORG = "11111111-0000-4000-8000-000000000000";

describe("organizationThemes", () => {
	beforeEach(() => {
		useThemeStore.setState({
			activeThemeId: DEFAULT_THEME_ID,
			customThemes: [],
			systemLightThemeId: "light",
			systemDarkThemeId: "dark",
			previewThemeId: null,
		});
	});

	test("namespaces org theme ids per organization and mode", () => {
		const themes = buildOrganizationThemes(ORG, CLOSO_DEFAULT_PROFILE.themes);
		expect(themes.map((t) => t.id)).toEqual([
			organizationThemeId(ORG, "light"),
			organizationThemeId(ORG, "dark"),
		]);
	});

	test("applies the pair as the system light/dark preference on the default theme", () => {
		expect(
			syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes),
		).toBe(true);
		const state = useThemeStore.getState();
		expect(state.systemLightThemeId).toBe(organizationThemeId(ORG, "light"));
		expect(state.systemDarkThemeId).toBe(organizationThemeId(ORG, "dark"));
		expect(state.activeThemeId).toBe("system");
		expect([
			organizationThemeId(ORG, "light"),
			organizationThemeId(ORG, "dark"),
		]).toContain(state.activeTheme?.id ?? "");
	});

	test("is idempotent when the same profile syncs again", () => {
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		const first = useThemeStore.getState().customThemes;
		expect(
			syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes),
		).toBe(false);
		expect(useThemeStore.getState().customThemes).toBe(first);
	});

	test("resets system preferences when switching to an unbranded organization", () => {
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		expect(useThemeStore.getState().systemLightThemeId).toContain(`org:${ORG}`);
		syncOrganizationThemes(
			useThemeStore,
			"22222222-0000-4000-8000-000000000000",
			{},
		);
		const state = useThemeStore.getState();
		expect(state.systemLightThemeId).toBe("light");
		expect(state.systemDarkThemeId).toBe("dark");
		expect(state.activeThemeId).toBe("system");
	});

	test("keeps a manually chosen non-org theme instead of overriding it", () => {
		useThemeStore.setState({ activeThemeId: "custom-editorial" });
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		const state = useThemeStore.getState();
		expect(state.activeThemeId).toBe("custom-editorial");
		expect(state.systemLightThemeId).toBe("light");
		expect(state.customThemes.map((t) => t.id)).toContain(
			organizationThemeId(ORG, "light"),
		);
	});

	test("shouldApplyOrganizationPair accepts system, built-in defaults, and org themes", () => {
		const base = { systemLightThemeId: "light", systemDarkThemeId: "dark" };
		expect(
			shouldApplyOrganizationPair({ ...base, activeThemeId: "system" }),
		).toBe(true);
		expect(
			shouldApplyOrganizationPair({ ...base, activeThemeId: "light" }),
		).toBe(true);
		expect(
			shouldApplyOrganizationPair({
				...base,
				activeThemeId: `org:${ORG}:light`,
			}),
		).toBe(true);
		expect(
			shouldApplyOrganizationPair({ ...base, activeThemeId: "nord" }),
		).toBe(false);
	});
});
