export const THEME_WAVE_DURATION_MS = 550;
export const THEME_WAVE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

let activeWave: HTMLElement | null = null;

export function prefersReducedMotion(
	matchMedia: (query: string) => MediaQueryList = (query) =>
		window.matchMedia(query),
): boolean {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function buildThemeWaveBackground(
	primary: string,
	accent: string,
	surface: string,
): string {
	const fallback = "rgba(128, 128, 128, 0.35)";
	return `linear-gradient(225deg, ${primary || fallback} 0%, ${accent || primary || fallback} 38%, ${surface || fallback} 78%)`;
}

export function runThemeWave(): void {
	if (typeof document === "undefined" || prefersReducedMotion()) return;
	const root = document.documentElement;
	const wave = document.createElement("div");
	if (typeof wave.animate !== "function") return;
	const styles = getComputedStyle(root);
	wave.setAttribute("aria-hidden", "true");
	wave.style.cssText = [
		"position:fixed",
		"inset:-30%",
		"z-index:9999",
		"pointer-events:none",
		"will-change:transform,opacity",
		`background:${buildThemeWaveBackground(
			styles.getPropertyValue("--primary").trim(),
			styles.getPropertyValue("--accent").trim(),
			styles.getPropertyValue("--shell-frame").trim() ||
				styles.getPropertyValue("--background").trim(),
		)}`,
	].join(";");
	activeWave?.remove();
	document.body.append(wave);
	activeWave = wave;
	const animation = wave.animate(
		[
			{ transform: "translate3d(30%, -30%, 0)", opacity: 0.5 },
			{ transform: "translate3d(-20%, 20%, 0)", opacity: 0.22, offset: 0.65 },
			{ transform: "translate3d(-40%, 40%, 0)", opacity: 0 },
		],
		{ duration: THEME_WAVE_DURATION_MS, easing: THEME_WAVE_EASING },
	);
	const cleanup = () => {
		if (activeWave === wave) activeWave = null;
		wave.remove();
	};
	animation.finished.then(cleanup, cleanup);
}
