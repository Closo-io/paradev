import type { OrganizationProfileThemes } from "@superset/shared/organization-profile";
import type { Theme } from "@superset/shared/themes/types";
import {
	resolveThemeModeFromId,
	SYSTEM_THEME_ID,
	type ThemeMode,
	useThemeStore,
} from "renderer/stores/theme/store";

export type { ThemeMode };

const DEFAULT_BUILTIN_IDS = new Set(["light", "dark"]);

type ThemeStoreLike = Pick<typeof useThemeStore, "getState" | "setState">;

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

function applyModeTarget(
	state: ReturnType<ThemeStoreLike["getState"]>,
	mode: ThemeMode,
	lightId: string | null,
	darkId: string | null,
): boolean {
	if (mode === "auto") {
		if (state.activeThemeId === SYSTEM_THEME_ID) return false;
		state.setTheme(SYSTEM_THEME_ID);
		return true;
	}
	const targetId = mode === "light" ? (lightId ?? "light") : (darkId ?? "dark");
	if (state.activeThemeId === targetId) return false;
	state.setTheme(targetId);
	return true;
}

export function hasCachedOrganizationPair(
	customThemes: readonly Theme[],
	organizationId: string,
): boolean {
	const lightId = organizationThemeId(organizationId, "light");
	const darkId = organizationThemeId(organizationId, "dark");
	return customThemes.some(
		(theme) => theme.id === lightId || theme.id === darkId,
	);
}

export function syncOrganizationThemes(
	store: ThemeStoreLike = useThemeStore,
	organizationId: string,
	themes: OrganizationProfileThemes,
): boolean {
	const incoming = buildOrganizationThemes(organizationId, themes);
	const state = store.getState();
	if (incoming.length === 0) {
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
		applyModeTarget(
			store.getState(),
			store.getState().preferredMode,
			null,
			null,
		);
		return true;
	}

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
	if (
		applyModeTarget(
			store.getState(),
			store.getState().preferredMode,
			lightId,
			darkId,
		)
	) {
		applied = true;
	}
	return applied;
}

export function resolveThemeMode(state: {
	activeThemeId: string;
	activeThemeType?: "light" | "dark" | null;
}): ThemeMode {
	return resolveThemeModeFromId(state.activeThemeId, state.activeThemeType);
}

function orgIdFromThemeId(themeId: string): string | null {
	if (!themeId.startsWith("org:")) return null;
	const end = themeId.lastIndexOf(":");
	return end > 4 ? themeId.slice(4, end) : null;
}

export function applyThemeMode(
	store: ThemeStoreLike = useThemeStore,
	mode: ThemeMode,
	organizationId?: string | null,
): void {
	const state = store.getState();
	state.setPreferredMode(mode);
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
