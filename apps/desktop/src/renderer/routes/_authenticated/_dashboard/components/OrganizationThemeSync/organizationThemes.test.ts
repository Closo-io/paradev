import { beforeEach, describe, expect, test } from "bun:test";
import { CLOSO_DEFAULT_PROFILE } from "@superset/shared/organization-profile";
import { useThemeStore } from "renderer/stores/theme/store";
import { DEFAULT_THEME_ID } from "shared/themes";
import {
	applyThemeMode,
	buildOrganizationThemes,
	organizationThemeId,
	resolveThemeMode,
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
			preferredMode: "auto",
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

	test("re-applies Closo when switching back from an unbranded organization", () => {
		const otherOrg = "22222222-0000-4000-8000-000000000000";
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		syncOrganizationThemes(useThemeStore, otherOrg, {});
		expect(useThemeStore.getState().systemDarkThemeId).toBe("dark");

		expect(
			syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes),
		).toBe(true);
		const state = useThemeStore.getState();
		expect(state.systemDarkThemeId).toBe(organizationThemeId(ORG, "dark"));
		expect(state.systemLightThemeId).toBe(organizationThemeId(ORG, "light"));
		expect(state.activeThemeId).toBe("system");
		expect(state.activeTheme?.ui.primary).toBe("#5865f2");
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

	test("cycles Light, Dark, and Auto within the active Closo pair", () => {
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		const lightId = organizationThemeId(ORG, "light");
		const darkId = organizationThemeId(ORG, "dark");

		applyThemeMode(useThemeStore, "light", ORG);
		let state = useThemeStore.getState();
		expect(state.activeThemeId).toBe(lightId);
		expect(state.activeTheme?.ui.primary).toBe("#5865f2");
		expect(resolveThemeMode({ activeThemeId: state.activeThemeId })).toBe(
			"light",
		);

		applyThemeMode(useThemeStore, "dark", ORG);
		state = useThemeStore.getState();
		expect(state.activeThemeId).toBe(darkId);
		expect(state.systemLightThemeId).toBe(lightId);
		expect(resolveThemeMode({ activeThemeId: state.activeThemeId })).toBe(
			"dark",
		);

		applyThemeMode(useThemeStore, "auto", ORG);
		state = useThemeStore.getState();
		expect(state.activeThemeId).toBe("system");
		expect(state.systemLightThemeId).toBe(lightId);
		expect(state.systemDarkThemeId).toBe(darkId);
		expect(resolveThemeMode({ activeThemeId: state.activeThemeId })).toBe(
			"auto",
		);
	});

	test("falls back to built-in light and dark when the organization has no brand theme", () => {
		syncOrganizationThemes(useThemeStore, ORG, {});
		applyThemeMode(useThemeStore, "light", ORG);
		expect(useThemeStore.getState().activeThemeId).toBe("light");
		applyThemeMode(useThemeStore, "dark", ORG);
		expect(useThemeStore.getState().activeThemeId).toBe("dark");
	});

	test("keeps an explicit Light or Dark choice across organization profile refetches", () => {
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		applyThemeMode(useThemeStore, "light", ORG);
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		expect(useThemeStore.getState().activeThemeId).toBe(
			organizationThemeId(ORG, "light"),
		);
	});

	test("carries the global Light, Dark, and Auto preference across company switches", () => {
		const orgB = "22222222-0000-4000-8000-000000000000";
		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);

		applyThemeMode(useThemeStore, "dark", ORG);
		expect(useThemeStore.getState().preferredMode).toBe("dark");
		syncOrganizationThemes(useThemeStore, orgB, CLOSO_DEFAULT_PROFILE.themes);
		expect(useThemeStore.getState().activeThemeId).toBe(
			organizationThemeId(orgB, "dark"),
		);

		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		applyThemeMode(useThemeStore, "light", ORG);
		expect(useThemeStore.getState().preferredMode).toBe("light");
		syncOrganizationThemes(useThemeStore, orgB, CLOSO_DEFAULT_PROFILE.themes);
		expect(useThemeStore.getState().activeThemeId).toBe(
			organizationThemeId(orgB, "light"),
		);

		syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
		applyThemeMode(useThemeStore, "auto", ORG);
		syncOrganizationThemes(useThemeStore, orgB, CLOSO_DEFAULT_PROFILE.themes);
		const state = useThemeStore.getState();
		expect(state.preferredMode).toBe("auto");
		expect(state.activeThemeId).toBe("system");
		expect(state.systemDarkThemeId).toBe(organizationThemeId(orgB, "dark"));
	});
});
