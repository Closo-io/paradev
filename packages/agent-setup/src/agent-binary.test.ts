import { describe, expect, test } from "bun:test";
import path from "node:path";
import {
	isWrapperBinDir,
	meetsMinVersion,
	parseAgentVersion,
	resolveAgentBinary,
} from "./agent-binary";
import { managedAgentBinaryPath } from "./managed-agent-binaries";
import { getBinDir } from "./paths";

const HOME = "/home/u";

function resolve(
	executables: string[],
	pathValue: string,
	platform: NodeJS.Platform = "darwin",
) {
	return resolveAgentBinary("claude", pathValue, {
		platform,
		homeDir: HOME,
		isExecutable: (file) => executables.includes(file),
	});
}

describe("resolveAgentBinary", () => {
	test("skips every wrapper dir, then takes the user's own install", () => {
		const wrapperDirs = [
			getBinDir(),
			`${HOME}/.paradev/bin`,
			`${HOME}/.paradev-dev/bin`,
			`${HOME}/.superset/bin`,
			`${HOME}/.superset-canary/bin`,
		];
		const pathValue = [...wrapperDirs, "/opt/homebrew/bin"].join(":");
		expect(
			resolve(
				[
					...wrapperDirs.map((dir) => `${dir}/claude`),
					"/opt/homebrew/bin/claude",
				],
				pathValue,
			),
		).toEqual({ path: "/opt/homebrew/bin/claude", source: "path" });
		expect(isWrapperBinDir(`${HOME}/projects/bin`, HOME)).toBe(false);
	});

	test("falls back to the copy the app installed", () => {
		const managed = managedAgentBinaryPath("claude");
		expect(resolve([managed], "/usr/bin:/bin")).toEqual({
			path: managed,
			source: "paradev",
		});
		expect(resolve([], "/usr/bin:/bin")).toBeNull();
	});

	test("finds claude.exe on Windows", () => {
		const dir = "C:\\Users\\u\\.local\\bin";
		const exe = path.join(dir, "claude.exe");
		expect(resolve([exe], `C:\\Windows;${dir}`, "win32")).toEqual({
			path: exe,
			source: "path",
		});
	});

	test("finds codex inside ChatGPT.app when PATH has no codex", () => {
		const bundled = path.join(
			"/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin",
			"codex",
		);
		const userBundled = path.join(
			HOME,
			"Applications/ChatGPT.app/Contents/Resources/codex-cli/bin",
			"codex",
		);
		expect(resolveCodex([bundled], "/usr/bin:/bin")).toEqual({
			path: bundled,
			source: "path",
		});
		expect(resolveCodex([userBundled], "/usr/bin:/bin")).toEqual({
			path: userBundled,
			source: "path",
		});
	});

	test("finds codex in fallback CLI dirs and skips wrapper dirs", () => {
		const homebrew = "/opt/homebrew/bin/codex";
		expect(resolveCodex([homebrew], `${HOME}/.paradev/bin:/usr/bin`)).toEqual({
			path: homebrew,
			source: "path",
		});
		const volta = path.join(HOME, ".volta/bin/codex");
		expect(resolveCodex([volta], "/usr/bin")).toEqual({
			path: volta,
			source: "path",
		});
	});

	test("finds codex.exe under Windows ChatGPT installs", () => {
		const exe = path.win32.join(
			"C:\\Users\\u\\AppData\\Local\\Programs\\ChatGPT",
			"Contents/Resources/codex-cli/bin",
			"codex.exe",
		);
		expect(
			resolveAgentBinary("codex", "C:\\Windows", {
				platform: "win32",
				homeDir: HOME,
				env: { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" },
				isExecutable: (file) => file === exe,
			}),
		).toEqual({ path: exe, source: "path" });
	});
});

describe("meetsMinVersion", () => {
	test("compares major, minor and patch, and lets an unreadable version through", () => {
		expect(meetsMinVersion("2.1.322", "2.1.226")).toBe(true);
		expect(meetsMinVersion("2.1.9", "2.1.226")).toBe(false);
		expect(meetsMinVersion("0.160.0", "0.160.0")).toBe(true);
		expect(meetsMinVersion("1.0.0-beta.1", "0.160.0")).toBe(true);
		expect(meetsMinVersion("dev", "2.1.226")).toBe(true);
	});

	test("parses ChatGPT.app's codex prerelease version and checks the floor", () => {
		const parsed = parseAgentVersion("codex-cli 0.176.0-alpha.10\n");
		expect(parsed).toBe("0.176.0-alpha.10");
		expect(parsed && meetsMinVersion(parsed, "0.160.0")).toBe(true);
		const older = parseAgentVersion("codex-cli 0.159.0-alpha.10");
		expect(older && meetsMinVersion(older, "0.160.0")).toBe(false);
	});
});

function resolveCodex(
	executables: string[],
	pathValue: string,
	platform: NodeJS.Platform = "darwin",
) {
	return resolveAgentBinary("codex", pathValue, {
		platform,
		homeDir: HOME,
		isExecutable: (file) => executables.includes(file),
	});
}
