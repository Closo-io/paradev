import { useEffect } from "react";
import { useThemeStore } from "renderer/stores/theme/store";
import { useOrganizationProfile } from "../../hooks/useOrganizationProfile";
import { syncOrganizationThemes } from "./organizationThemes";

export function OrganizationThemeSync() {
	const { organizationId, profile, isLoading } = useOrganizationProfile();
	const themes = profile?.themes;

	useEffect(() => {
		if (!organizationId || isLoading) return;
		syncOrganizationThemes(useThemeStore, organizationId, themes ?? {});
	}, [organizationId, isLoading, themes]);

	return null;
}
