import { describe, expect, test } from "bun:test";
import { DEFAULT_COMPANY_SEEDS } from "../company-workspaces/default-companies";
import { APPZ_DEFAULT_PROFILE } from "./appz-seed";
import { CLOSO_DEFAULT_PROFILE } from "./closo-seed";
import { INTEGRA_DEFAULT_PROFILE } from "./integra-seed";

describe("default company profiles", () => {
	test("Appz uses its orange primary, purple accent and tinted shell", () => {
		const { light, dark } = APPZ_DEFAULT_PROFILE.themes;
		expect(light?.ui.primary).toBe("#ff3d00");
		expect(light?.ui.accent).toBe("#efeafd");
		expect(light?.ui.sidebar).toBe("#fff1ea");
		expect(dark?.ui.background).toBe("#0f0d0c");
		expect(dark?.ui.sidebar).toBe("#1c1512");
		expect(light?.css).toContain("--shell-frame: #fff1ea");
		expect(dark?.css).toContain("--shell-frame: #1c1512");
	});

	test("Integra uses teal and gold with Manrope and PT Mono", () => {
		const { light, dark } = INTEGRA_DEFAULT_PROFILE.themes;
		expect(light?.ui.primary).toBe("#11877e");
		expect(light?.ui.warning).toBe("#d9a514");
		expect(light?.ui.sidebar).toBe("#e5f4f0");
		expect(dark?.ui.background).toBe("#0d1416");
		expect(dark?.ui.sidebar).toBe("#10201e");
		expect(light?.css).toContain("'Manrope'");
		expect(light?.css).toContain("'PT Mono'");
	});

	test("Closo shell tint survives sanitization and every default company resolves a theme", () => {
		expect(CLOSO_DEFAULT_PROFILE.themes.light?.css).toContain(
			"--shell-frame: #eceeff",
		);
		const branded = DEFAULT_COMPANY_SEEDS.filter((seed) => !seed.grayTheme).map(
			(seed) => seed.slug,
		);
		expect(branded).toEqual(["closo", "allpaypayz", "ai-integra"]);
		expect(DEFAULT_COMPANY_SEEDS.map((seed) => seed.name)).toEqual([
			"Closo",
			"Appz",
			"Integra",
			"Personal",
		]);
	});
});
