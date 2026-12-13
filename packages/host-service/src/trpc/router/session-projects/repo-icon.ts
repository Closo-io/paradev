import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const MAX_REPO_ICON_BYTES = 96 * 1024;

const REPO_ICON_CANDIDATES: ReadonlyArray<readonly [string, string]> = [
	["public/favicon.svg", "image/svg+xml"],
	["public/logo.svg", "image/svg+xml"],
	["public/logo.png", "image/png"],
	["public/apple-touch-icon.png", "image/png"],
	["public/favicon.ico", "image/x-icon"],
	["src/app/icon.svg", "image/svg+xml"],
	["src/app/favicon.ico", "image/x-icon"],
];

export function findRepoIconDataUrl(
	candidateDirs: readonly string[],
): string | null {
	const dirs = [
		...new Set(
			candidateDirs
				.map((dir) => dir.trim())
				.filter((dir) => dir.startsWith("/") || /^[A-Za-z]:[\\/]/.test(dir)),
		),
	];
	for (const dir of dirs) {
		for (const [relative, mime] of REPO_ICON_CANDIDATES) {
			const filePath = join(dir, relative);
			try {
				if (
					!existsSync(filePath) ||
					statSync(filePath).size > MAX_REPO_ICON_BYTES
				)
					continue;
				const base64 = readFileSync(filePath).toString("base64");
				return `data:${mime};base64,${base64}`;
			} catch {}
		}
	}
	return null;
}
