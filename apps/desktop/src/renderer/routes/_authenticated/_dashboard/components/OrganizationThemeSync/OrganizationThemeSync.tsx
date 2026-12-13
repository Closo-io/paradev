import { useEffect, useRef } from "react";
import { runThemeColorTransition } from "renderer/lib/theme-transition";
import { useThemeStore } from "renderer/stores/theme/store";
import { useOrganizationProfile } from "../../hooks/useOrganizationProfile";
import {
	hasCachedOrganizationPair,
	organizationThemeId,
	syncOrganizationThemes,
} from "./organizationThemes";

export function OrganizationThemeSync() {
	const { organizationId, profile, isLoading } = useOrganizationProfile();
	const themes = profile?.themes;
	const previousOrgRef = useRef<string | null>(null);

	useEffect(() => {
		if (!organizationId) return;
		if (
			previousOrgRef.current !== null &&
			previousOrgRef.current !== organizationId
		) {
			runThemeColorTransition();
		}
		previousOrgRef.current = organizationId;
		if (isLoading) {
			const state = useThemeStore.getState();
			if (state.activeThemeId.startsWith(`org:${organizationId}:`)) return;
			if (hasCachedOrganizationPair(state.customThemes, organizationId)) {
				const light = state.customThemes.find(
					(theme) => theme.id === organizationThemeId(organizationId, "light"),
				);
				const dark = state.customThemes.find(
					(theme) => theme.id === organizationThemeId(organizationId, "dark"),
				);
				syncOrganizationThemes(useThemeStore, organizationId, {
					...(light ? { light } : {}),
					...(dark ? { dark } : {}),
				});
			}
			return;
		}
		syncOrganizationThemes(useThemeStore, organizationId, themes ?? {});
	}, [organizationId, isLoading, themes]);

	return null;
}
