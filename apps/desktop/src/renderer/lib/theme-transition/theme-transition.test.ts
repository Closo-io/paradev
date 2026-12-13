import { afterEach, expect, test } from "bun:test";
import {
	prefersReducedMotion,
	runThemeColorTransition,
	THEME_TRANSITION_CLASS,
	THEME_TRANSITION_CLEANUP_MS,
	THEME_TRANSITION_DURATION_MS,
} from "./theme-transition";

afterEach(() => {
	document.documentElement.classList.remove(THEME_TRANSITION_CLASS);
});

test("prefersReducedMotion reads the reduced-motion media query", () => {
	expect(
		prefersReducedMotion(() => ({ matches: true }) as MediaQueryList),
	).toBe(true);
	expect(
		prefersReducedMotion(() => ({ matches: false }) as MediaQueryList),
	).toBe(false);
});

test("toggles a temporary class on documentElement without creating any fullscreen overlay", async () => {
	expect(THEME_TRANSITION_DURATION_MS).toBeGreaterThanOrEqual(320);
	expect(THEME_TRANSITION_DURATION_MS).toBeLessThanOrEqual(400);
	const childrenBefore = document.body.childElementCount;
	runThemeColorTransition();
	expect(
		document.documentElement.classList.contains(THEME_TRANSITION_CLASS),
	).toBe(true);
	expect(document.body.childElementCount).toBe(childrenBefore);

	await new Promise((resolve) =>
		setTimeout(resolve, THEME_TRANSITION_CLEANUP_MS + 40),
	);
	expect(
		document.documentElement.classList.contains(THEME_TRANSITION_CLASS),
	).toBe(false);
});

test("skips the transition entirely when reduced motion is requested", () => {
	const original = window.matchMedia;
	window.matchMedia = ((query: string) => ({
		matches: query.includes("prefers-reduced-motion"),
	})) as typeof window.matchMedia;
	try {
		runThemeColorTransition();
		expect(
			document.documentElement.classList.contains(THEME_TRANSITION_CLASS),
		).toBe(false);
	} finally {
		window.matchMedia = original;
	}
});
