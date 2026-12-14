import { accessSync, constants, existsSync, statSync } from "node:fs";
import path from "node:path";
import {
	isManagedCodingAgent,
	managedAgentBinaryPath,
} from "./managed-agent-binaries";
import { getBinDir, resolveUserHomeDir, withPathDirs } from "./paths";

/** Home dirs whose `bin` holds Paradev's wrappers: this build's, and renamed or dev builds'. */
const WRAPPER_HOME_DIRS = [
	".paradev",
	".paradev-*",
	".superset",
	".superset-*",
];

/** The wrapper dirs as a POSIX `case` pattern, for the wrapper script's own lookup. */
export function wrapperBinDirCasePattern(): string {
	return [
		`"${getBinDir()}"`,
		...WRAPPER_HOME_DIRS.map((dir) => `"$HOME"/${dir}/bin`),
	].join("|");
}

const WRAPPER_HOME_DIR_PATTERNS = WRAPPER_HOME_DIRS.map(
	(glob) =>
		new RegExp(`^${glob.replaceAll(".", "\\.").replaceAll("*", ".*")}$`),
);

/** A PATH dir that holds Paradev's wrappers, never a real agent. */
export function isWrapperBinDir(
	dir: string,
	homeDir: string = resolveUserHomeDir(),
): boolean {
	const resolved = path.resolve(dir);
	if (resolved === path.resolve(getBinDir())) return true;
	if (path.basename(resolved) !== "bin") return false;
	const parent = path.dirname(resolved);
	return (
		path.dirname(parent) === path.resolve(homeDir) &&
		WRAPPER_HOME_DIR_PATTERNS.some((pattern) =>
			pattern.test(path.basename(parent)),
		)
	);
}

export function isExecutableFile(filePath: string): boolean {
	try {
		if (!statSync(filePath).isFile()) return false;
		accessSync(filePath, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

/** Windows runs `claude.exe` from the native installer; it can't exec a bare name. */
function binaryNames(binary: string, platform: NodeJS.Platform): string[] {
	return platform === "win32" ? [`${binary}.exe`, `${binary}.com`] : [binary];
}

export interface ResolveAgentBinaryOptions {
	platform?: NodeJS.Platform;
	homeDir?: string;
	env?: NodeJS.ProcessEnv;
	isExecutable?: (filePath: string) => boolean;
}

export interface AgentBinary {
	path: string;
	/** `path`: the user's own install. `paradev`: the copy the app installed. */
	source: "path" | "paradev";
}

/**
 * The real agent binary for `binary`: the user's own on PATH first, wrapper
 * dirs skipped, then the copy the app installed. The desktop, host-service
 * and the wrapper scripts all resolve agents this way.
 */
const WELL_KNOWN_HOME_BIN_DIRS: Readonly<Record<string, readonly string[]>> = {
	kimi: [".kimi-code/bin"],
	codex: [
		".local/bin",
		".npm-global/bin",
		".volta/bin",
		".fnm/aliases/default/bin",
	],
};

const SYSTEM_FALLBACK_BIN_DIRS = ["/opt/homebrew/bin", "/usr/local/bin"];
const CHATGPT_CODEX_BIN = "Contents/Resources/codex-cli/bin";

function chatGptAppBinDirs(
	platform: NodeJS.Platform,
	homeDir: string,
	env: NodeJS.ProcessEnv,
): string[] {
	if (platform === "darwin") {
		return [
			path.join("/Applications/ChatGPT.app", CHATGPT_CODEX_BIN),
			path.join(homeDir, "Applications/ChatGPT.app", CHATGPT_CODEX_BIN),
		];
	}
	if (platform === "win32") {
		const roots = [
			env.LOCALAPPDATA
				? path.win32.join(env.LOCALAPPDATA, "Programs", "ChatGPT")
				: null,
			env.ProgramFiles ? path.win32.join(env.ProgramFiles, "ChatGPT") : null,
			env.ProgramW6432 ? path.win32.join(env.ProgramW6432, "ChatGPT") : null,
		];
		return roots
			.filter((root): root is string => Boolean(root))
			.map((root) => path.win32.join(root, CHATGPT_CODEX_BIN));
	}
	return [];
}

export function wellKnownAgentBinaryCandidates(
	binary: string,
	options: Omit<ResolveAgentBinaryOptions, "isExecutable"> = {},
): string[] {
	const platform = options.platform ?? process.platform;
	const homeDir = options.homeDir ?? resolveUserHomeDir();
	const env = options.env ?? process.env;
	const dirs = [
		...(binary === "codex" ? chatGptAppBinDirs(platform, homeDir, env) : []),
		...(WELL_KNOWN_HOME_BIN_DIRS[binary] ?? []).map((relDir) =>
			path.join(homeDir, relDir),
		),
		...(env.NVM_BIN ? [env.NVM_BIN] : []),
		...SYSTEM_FALLBACK_BIN_DIRS,
	];
	const names = binaryNames(binary, platform);
	const joinPath = platform === "win32" ? path.win32.join : path.join;
	return dirs
		.filter((dir) => !isWrapperBinDir(dir, homeDir))
		.flatMap((dir) => names.map((name) => joinPath(dir, name)));
}

/** User-level CLI install dirs outside the default PATH (e.g. Kimi Code's bundled CLI). */
export function wellKnownAgentBinDirs(
	homeDir: string = resolveUserHomeDir(),
): string[] {
	return [
		...new Set(
			Object.keys(WELL_KNOWN_HOME_BIN_DIRS)
				.flatMap((binary) =>
					wellKnownAgentBinaryCandidates(binary, { homeDir }).map((candidate) =>
						path.dirname(candidate),
					),
				)
				.filter((dir) => existsSync(dir)),
		),
	];
}

/** Appends existing well-known agent bin dirs (e.g. ChatGPT.app's codex-cli) to a PATH env. */
export function withWellKnownAgentBinDirs(
	env: Record<string, string>,
): Record<string, string> {
	return withPathDirs(env, { last: wellKnownAgentBinDirs() });
}

export function resolveAgentBinary(
	binary: string,
	pathValue: string,
	options: ResolveAgentBinaryOptions = {},
): AgentBinary | null {
	const platform = options.platform ?? process.platform;
	const isExecutable = options.isExecutable ?? isExecutableFile;
	const delimiter = platform === "win32" ? ";" : ":";
	for (const dir of pathValue.split(delimiter)) {
		if (!dir || isWrapperBinDir(dir, options.homeDir)) continue;
		for (const name of binaryNames(binary, platform)) {
			const candidate = path.join(dir, name);
			if (isExecutable(candidate)) return { path: candidate, source: "path" };
		}
	}
	for (const candidate of wellKnownAgentBinaryCandidates(binary, options)) {
		if (isExecutable(candidate)) return { path: candidate, source: "path" };
	}
	if (!isManagedCodingAgent(binary)) return null;
	const managed = managedAgentBinaryPath(binary);
	return isExecutable(managed) ? { path: managed, source: "paradev" } : null;
}

export function parseAgentVersion(output: string): string | null {
	return output.match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/)?.[0] ?? null;
}

/** Major.minor.patch comparison; a version it can't read passes, as before. */
export function meetsMinVersion(found: string, minimum: string): boolean {
	const parts = (version: string) =>
		version
			.match(/(\d+)\.(\d+)\.(\d+)/)
			?.slice(1, 4)
			.map(Number) ?? null;
	const have = parts(found);
	const want = parts(minimum);
	if (!have || !want) return true;
	for (let i = 0; i < 3; i++) {
		if ((have[i] ?? 0) !== (want[i] ?? 0)) {
			return (have[i] ?? 0) > (want[i] ?? 0);
		}
	}
	return true;
}
