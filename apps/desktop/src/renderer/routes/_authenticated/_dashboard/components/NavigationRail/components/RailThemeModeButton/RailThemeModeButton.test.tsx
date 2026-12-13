import { afterEach, beforeEach, expect, test } from "bun:test";
import { CLOSO_DEFAULT_PROFILE } from "@superset/shared/organization-profile";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
	organizationThemeId,
	syncOrganizationThemes,
} from "renderer/routes/_authenticated/_dashboard/components/OrganizationThemeSync/organizationThemes";
import type { CollectionsContextType } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { CollectionsContext } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { useThemeStore } from "renderer/stores/theme/store";
import { RailThemeModeButton } from "./RailThemeModeButton";

const ORG = "11111111-0000-4000-8000-000000000000";

afterEach(cleanup);

beforeEach(() => {
	useThemeStore.setState({
		activeThemeId: "light",
		customThemes: [],
		systemLightThemeId: "light",
		systemDarkThemeId: "dark",
		preferredMode: "auto",
		previewThemeId: null,
	});
	syncOrganizationThemes(useThemeStore, ORG, CLOSO_DEFAULT_PROFILE.themes);
});

test("switches Closo between Light, Dark, and Auto from the rail control", async () => {
	render(
		<CollectionsContext.Provider
			value={{ activeOrganizationId: ORG } as CollectionsContextType}
		>
			<RailThemeModeButton />
		</CollectionsContext.Provider>,
	);

	const trigger = screen.getByRole("button", { name: "Theme: Auto" });
	expect(trigger).toBeTruthy();

	const choose = async (label: string) => {
		fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
		fireEvent.click(trigger);
		const item = await screen.findByText(label);
		fireEvent.click(item);
	};

	await choose("Light");
	expect(useThemeStore.getState().activeThemeId).toBe(
		organizationThemeId(ORG, "light"),
	);
	expect(screen.getByRole("button", { name: "Theme: Light" })).toBeTruthy();

	await choose("Dark");
	expect(useThemeStore.getState().activeThemeId).toBe(
		organizationThemeId(ORG, "dark"),
	);
	expect(screen.getByRole("button", { name: "Theme: Dark" })).toBeTruthy();

	await choose("Auto");
	const state = useThemeStore.getState();
	expect(state.activeThemeId).toBe("system");
	expect(state.systemLightThemeId).toBe(organizationThemeId(ORG, "light"));
	expect(state.systemDarkThemeId).toBe(organizationThemeId(ORG, "dark"));
	expect(screen.getByRole("button", { name: "Theme: Auto" })).toBeTruthy();
});
