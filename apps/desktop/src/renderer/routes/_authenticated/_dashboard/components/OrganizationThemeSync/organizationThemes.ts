import type { OrganizationProfileThemes } from "@superset/shared/organization-profile";
import type { Theme } from "@superset/shared/themes/types";
import { SYSTEM_THEME_ID, useThemeStore } from "renderer/stores/theme/store";

const DEFAULT_BUILTIN_IDS = new Set(["light", "dark"]);

export function organizationThemeId(
	organizationId: string,
	mode: "light" | "dark",
): string {
	return `org:${organizationId}:${mode}`;
}

export function buildOrganizationThemes(
	organizationId: string,
	themes: OrganizationProfileThemes,
): Theme[] {
	const result: Theme[] = [];
	if (themes.light) {
		result.push({
			...themes.light,
			id: organizationThemeId(organizationId, "light"),
			type: "light",
		});
	}
	if (themes.dark) {
		result.push({
			...themes.dark,
			id: organizationThemeId(organizationId, "dark"),
			type: "dark",
		});
	}
	return result;
}

export function shouldApplyOrganizationPair(state: {
	activeThemeId: string;
	systemLightThemeId: string;
	systemDarkThemeId: string;
}): boolean {
	return (
		state.activeThemeId === SYSTEM_THEME_ID ||
		DEFAULT_BUILTIN_IDS.has(state.activeThemeId) ||
		state.activeThemeId.startsWith("org:")
	);
}

export function syncOrganizationThemes(
	store: Pick<typeof useThemeStore, "getState" | "setState"> = useThemeStore,
	organizationId: string,
	themes: OrganizationProfileThemes,
): boolean {
	const incoming = buildOrganizationThemes(organizationId, themes);
	if (incoming.length === 0) {
		const state = store.getState();
		const staleOrgPref =
			state.systemLightThemeId.startsWith("org:") ||
			state.systemDarkThemeId.startsWith("org:");
		if (!staleOrgPref || !shouldApplyOrganizationPair(state)) return false;
		if (state.systemLightThemeId !== "light") {
			state.setSystemThemePreference("light", "light");
		}
		if (state.systemDarkThemeId !== "dark") {
			state.setSystemThemePreference("dark", "dark");
		}
		if (state.activeThemeId.startsWith("org:")) {
			state.setTheme(SYSTEM_THEME_ID);
		}
		return true;
	}

	const state = store.getState();
	const byId = new Map(state.customThemes.map((theme) => [theme.id, theme]));
	let changed = false;
	for (const theme of incoming) {
		const existing = byId.get(theme.id);
		const normalized = { ...theme, isCustom: true, isBuiltIn: false };
		if (!existing || JSON.stringify(existing) !== JSON.stringify(normalized)) {
			byId.set(theme.id, normalized);
			changed = true;
		}
	}
	if (!changed) return false;

	state.upsertCustomThemes(incoming);
	const lightId = themes.light
		? organizationThemeId(organizationId, "light")
		: null;
	const darkId = themes.dark
		? organizationThemeId(organizationId, "dark")
		: null;
	const applyPair = shouldApplyOrganizationPair(store.getState());
	if (applyPair && lightId) {
		store.getState().setSystemThemePreference("light", lightId);
	}
	if (applyPair && darkId) {
		store.getState().setSystemThemePreference("dark", darkId);
	}
	if (applyPair && store.getState().activeThemeId !== SYSTEM_THEME_ID) {
		store.getState().setTheme(SYSTEM_THEME_ID);
	}
	return true;
}
