export function formatSessionElapsed(start: number, now: number) {
	const seconds = Math.max(0, Math.floor((now - start) / 1000));
	const pad = (n: number) => String(n).padStart(2, "0");
	return [
		...(seconds >= 3600 ? [String(Math.floor(seconds / 3600))] : []),
		pad(Math.floor(seconds / 60) % 60),
		pad(seconds % 60),
	].join(":");
}
