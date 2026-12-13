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
	if (changed) state.upsertCustomThemes(incoming);
	const lightId = themes.light
		? organizationThemeId(organizationId, "light")
		: null;
	const darkId = themes.dark
		? organizationThemeId(organizationId, "dark")
		: null;
	if (!shouldApplyOrganizationPair(store.getState())) return changed;

	let applied = changed;
	const current = store.getState();
	if (lightId && current.systemLightThemeId !== lightId) {
		current.setSystemThemePreference("light", lightId);
		applied = true;
	}
	if (darkId && store.getState().systemDarkThemeId !== darkId) {
		store.getState().setSystemThemePreference("dark", darkId);
		applied = true;
	}
	if (applied && store.getState().activeThemeId !== SYSTEM_THEME_ID) {
		store.getState().setTheme(SYSTEM_THEME_ID);
	}
	return applied;
}

export type ThemeMode = "light" | "dark" | "auto";

export function resolveThemeMode(state: {
	activeThemeId: string;
	activeThemeType?: "light" | "dark" | null;
}): ThemeMode {
	if (state.activeThemeId === SYSTEM_THEME_ID) return "auto";
	if (
		state.activeThemeId === "light" ||
		state.activeThemeId.endsWith(":light")
	) {
		return "light";
	}
	if (state.activeThemeId === "dark" || state.activeThemeId.endsWith(":dark")) {
		return "dark";
	}
	return state.activeThemeType ?? "light";
}

function orgIdFromThemeId(themeId: string): string | null {
	if (!themeId.startsWith("org:")) return null;
	const end = themeId.lastIndexOf(":");
	return end > 4 ? themeId.slice(4, end) : null;
}

export function applyThemeMode(
	store: Pick<typeof useThemeStore, "getState"> = useThemeStore,
	mode: ThemeMode,
	organizationId?: string | null,
): void {
	const state = store.getState();
	if (mode === "auto") {
		state.setTheme(SYSTEM_THEME_ID);
		return;
	}
	const hasTheme = (id: string) =>
		state.customThemes.some((theme) => theme.id === id);
	const preferredId =
		mode === "light" ? state.systemLightThemeId : state.systemDarkThemeId;
	const orgId =
		organizationId ??
		orgIdFromThemeId(state.activeThemeId) ??
		orgIdFromThemeId(state.systemLightThemeId) ??
		orgIdFromThemeId(state.systemDarkThemeId);
	const orgThemeId = orgId ? organizationThemeId(orgId, mode) : null;
	const targetId =
		preferredId.startsWith("org:") && hasTheme(preferredId)
			? preferredId
			: orgThemeId && hasTheme(orgThemeId)
				? orgThemeId
				: null;
	if (targetId) {
		state.setSystemThemePreference(mode, targetId);
		state.setTheme(targetId);
		return;
	}
	state.setTheme(mode);
}
