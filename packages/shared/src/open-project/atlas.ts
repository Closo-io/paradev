export const ATLAS_ORIGIN = "https://atlas.closo.io";
export const CLOSO_TRACKER = "https://op.closo.io";
export function isClosoTracker(url?: string | null) {
	if (!url) return false;
	try {
		return new URL(url).origin === CLOSO_TRACKER;
	} catch {
		return false;
	}
}

// This text is stored in Closo's tracker, including when a task starts outside the desktop.
const ARTICLE =
	"Atlas · обновить статью о функции, её назначении и ограничениях.";
const EXAMPLE = "Atlas · добавить пример использования и ссылку на статью.";
const requirement = [ARTICLE, EXAMPLE];
export function isFeatureTask(type?: string | null, subject = "") {
	return (
		/^(?:feature|new feature|user story|фича|функция|новая функция|новая функциональность|история пользователя|пользовательская история)$/iu.test(
			type?.trim() ?? "",
		) ||
		/^(?:feat(?:\([^)]+\))?!?:|\[(?:feat|feature|фича|новая функция)\]|(?:фича|новая функция):)/iu.test(
			subject.trim(),
		)
	);
}
export function requiresAtlas(description: string) {
	return requirement.some((item) => description.includes(item));
}
export function atlasArticle(value: string): string | null {
	try {
		const url = new URL(value.trim());
		if (
			url.origin !== ATLAS_ORIGIN ||
			url.username ||
			url.password ||
			url.search ||
			!["/", "/index.html"].includes(url.pathname)
		)
			return null;
		if (!/^#[a-z0-9][\w-]{0,119}$/i.test(url.hash)) return null;
		return url.href;
	} catch {
		return null;
	}
}
export function linkedArticle(text: string) {
	const proof = /^Atlas → (\S+)/m.exec(text);
	if (proof) return atlasArticle(proof[1] ?? "");
	const matches =
		text.match(
			/https:\/\/atlas\.closo\.io\/(?:index\.html)?#[\w-]+(?=\s|[)>.,\]]|$)/gi,
		) ?? [];
	for (const candidate of matches) {
		const url = atlasArticle(candidate);
		if (url) return url;
	}
	return null;
}
export function withAtlasChecklist(description: string) {
	const lines = description.split("\n");
	const missing = requirement.filter(
		(item) =>
			!lines.some(
				(line) => /^\s*[-+*]\s+\[[ x]\]\s+/i.test(line) && line.includes(item),
			),
	);
	if (!missing.length) return description;
	return [
		description.trimEnd(),
		missing.map((item) => "- [ ] " + item).join("\n"),
	]
		.filter(Boolean)
		.join("\n\n");
}
export function recordAtlasArticle(description: string, link: string) {
	const url = atlasArticle(link);
	if (!url) return null;
	const updated = withAtlasChecklist(description)
		.split("\n")
		.map((line) => {
			const item = requirement.find((text) => line.includes(text));
			if (!item) return line;
			return line.replace(/^(\s*[-+*]\s+)\[ \]/, "$1[x]");
		})
		.join("\n");
	const proof = "Atlas → " + url;
	return /^Atlas → https:\/\/atlas\.closo\.io\/\S+/m.test(updated)
		? updated.replace(/^Atlas → https:\/\/atlas\.closo\.io\/\S+/m, proof)
		: updated.trimEnd() + "\n\n" + proof;
}
export function atlasComplete(description: string) {
	const lines = description.split("\n");
	return (
		requirement.every((text) =>
			lines.some(
				(line) => /^\s*[-+*]\s+\[x\]\s+/i.test(line) && line.includes(text),
			),
		) && !!linkedArticle(description)
	);
}
