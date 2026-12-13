import { expect, test } from "bun:test";
import {
	buildThemeWaveBackground,
	prefersReducedMotion,
	runThemeWave,
	THEME_WAVE_DURATION_MS,
} from "./theme-transition";

test("theme wave respects reduced motion and stays within the 500-600ms budget", () => {
	expect(
		prefersReducedMotion(() => ({ matches: true }) as MediaQueryList),
	).toBe(true);
	expect(
		prefersReducedMotion(() => ({ matches: false }) as MediaQueryList),
	).toBe(false);
	expect(THEME_WAVE_DURATION_MS).toBeGreaterThanOrEqual(500);
	expect(THEME_WAVE_DURATION_MS).toBeLessThanOrEqual(600);
	const before = document.querySelectorAll('[aria-hidden="true"]').length;
	runThemeWave();
	expect(document.querySelectorAll('[aria-hidden="true"]').length).toBe(before);
});

test("builds a diagonal top-right to bottom-left gradient from theme colors", () => {
	const background = buildThemeWaveBackground("#ff3d00", "#846cd5", "#0f0d0c");
	expect(background).toContain("225deg");
	expect(background).toContain("#ff3d00");
	expect(background).toContain("#846cd5");
});
