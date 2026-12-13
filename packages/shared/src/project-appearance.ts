export type InferredProjectAppearance = {
	icon: string;
	color: string;
};

const word = (pattern: string) =>
	new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, "iu");

const BRAND_COLORS: ReadonlyArray<readonly [RegExp, string]> = [
	[/^(closo|клосо)(?![\p{L}\p{N}_])/iu, "#5865f2"],
	[/^(appz|allpaypayz)(?![\p{L}\p{N}_])/iu, "#ff3d00"],
	[/^(ai[\s-]?integra|integra)(?![\p{L}\p{N}_])/iu, "#11877e"],
	[/^personal(?![\p{L}\p{N}_])/iu, "#6b7280"],
];

const ICON_RULES: ReadonlyArray<readonly [RegExp, string]> = [
	[
		word("design|brand|ui|ux|palette|figma|дизайн\\p{L}*|бренд\\p{L}*"),
		"paint-brush",
	],
	[
		word("qa|test\\p{L}*|autotest\\p{L}*|качество|автотест\\p{L}*"),
		"test-tube",
	],
	[
		word(
			"infra\\p{L}*|deploy\\p{L}*|monitoring|devops|ops|сервер\\p{L}*|выклад\\p{L}*|деплой\\p{L}*",
		),
		"shield-check",
	],
	[
		word(
			"payment\\p{L}*|billing|pay|finance|платеж\\p{L}*|оплат\\p{L}*|биллинг\\p{L}*",
		),
		"credit-card",
	],
	[
		word(
			"legal|docs?|document\\p{L}*|contract\\p{L}*|договор\\p{L}*|документ\\p{L}*",
		),
		"file-text",
	],
	[
		word("marketing|seo|ads|smm|маркетинг\\p{L}*|реклам\\p{L}*"),
		"megaphone-simple",
	],
	[word("backend|back-end|api|server\\p{L}*|ml|бэкенд\\p{L}*"), "hard-drives"],
	[
		word("frontend|front-end|web|site|cms|сайт\\p{L}*|фронтенд\\p{L}*"),
		"globe-simple",
	],
	[
		word("leads?|clients?|support|клиент\\p{L}*|поддержк\\p{L}*"),
		"users-three",
	],
	[word("mcp|agents?|ai"), "rocket-launch"],
];

export function inferProjectAppearance(
	name: string,
	repositoryPaths: readonly string[] = [],
): InferredProjectAppearance {
	const repoNames = repositoryPaths
		.map((repoPath) => repoPath.replace(/\/+$/, "").split("/").at(-1) ?? "")
		.join(" ");
	const haystack = `${name} ${repoNames}`;
	const brandColor = BRAND_COLORS.find(([pattern]) =>
		pattern.test(name.trim()),
	)?.[1];
	for (const [pattern, icon] of ICON_RULES) {
		if (pattern.test(haystack)) {
			return { icon, color: brandColor ?? "#64748b" };
		}
	}
	return { icon: "folder-simple", color: brandColor ?? "#6b7280" };
}
