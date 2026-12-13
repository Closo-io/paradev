import { useEffect } from "react";
import { SYSTEM_THEME_ID, useThemeStore } from "renderer/stores/theme/store";
import { useOrganizationProfile } from "../../hooks/useOrganizationProfile";
import { syncOrganizationThemes } from "./organizationThemes";

export function OrganizationThemeSync() {
	const { organizationId, profile, isLoading } = useOrganizationProfile();
	const themes = profile?.themes;

	useEffect(() => {
		if (!organizationId) return;
		if (isLoading) {
			const state = useThemeStore.getState();
			if (
				state.activeThemeId.startsWith("org:") &&
				!state.activeThemeId.startsWith(`org:${organizationId}:`)
			) {
				state.setTheme(SYSTEM_THEME_ID);
			}
			return;
		}
		syncOrganizationThemes(useThemeStore, organizationId, themes ?? {});
	}, [organizationId, isLoading, themes]);

	return null;
}
