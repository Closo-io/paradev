export const THEME_TRANSITION_DURATION_MS = 360;
export const THEME_TRANSITION_CLEANUP_MS = 420;
export const THEME_TRANSITION_CLASS = "theme-color-transition";

let cleanupTimer: ReturnType<typeof setTimeout> | null = null;

export function prefersReducedMotion(
	matchMedia: (query: string) => MediaQueryList = (query) =>
		window.matchMedia(query),
): boolean {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function runThemeColorTransition(): void {
	if (typeof document === "undefined" || prefersReducedMotion()) return;
	const root = document.documentElement;
	root.classList.add(THEME_TRANSITION_CLASS);
	if (cleanupTimer !== null) clearTimeout(cleanupTimer);
	cleanupTimer = setTimeout(() => {
		root.classList.remove(THEME_TRANSITION_CLASS);
		cleanupTimer = null;
	}, THEME_TRANSITION_CLEANUP_MS);
}
