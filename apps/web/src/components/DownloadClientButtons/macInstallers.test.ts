import { expect, test } from "bun:test";
import { DESKTOP_RELEASES_URL } from "@superset/shared/app-identity";
import { macInstallers } from "./macInstallers";

test("the two chip choices match the published macOS asset names", () => {
	expect(macInstallers).toEqual([
		{
			chip: "Apple Silicon",
			href: `${DESKTOP_RELEASES_URL}/download/Paradev-arm64.dmg`,
		},
		{ chip: "Intel", href: `${DESKTOP_RELEASES_URL}/download/Paradev-x64.dmg` },
	]);
});
