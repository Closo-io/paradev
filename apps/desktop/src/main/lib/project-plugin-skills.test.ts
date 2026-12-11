import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	hasProjectPluginSkills,
	installProjectPluginSkills,
	projectPluginSkillsDir,
} from "./project-plugin-skills";

let repoPath: string;

beforeEach(() => {
	repoPath = fs.mkdtempSync(path.join(os.tmpdir(), "org-pack-skills-"));
});

afterEach(() => {
	fs.rmSync(repoPath, { recursive: true, force: true });
});

describe("projectPluginSkills", () => {
	test("copies skills/<skill>/SKILL.md into <repo>/.agents/skills/<plugin>/ and ignores other files", () => {
		const result = installProjectPluginSkills({
			repoPath,
			pluginName: "closo-openproject",
			files: new Map([
				["plugin.json", Buffer.from("{}")],
				["skills/op/SKILL.md", Buffer.from("# OpenProject")],
				["skills/op/reference.md", Buffer.from("ref")],
			]),
		});
		expect(result.installedSkills).toEqual(["op"]);
		const skillFile = path.join(
			repoPath,
			".agents",
			"skills",
			"closo-openproject",
			"op",
			"SKILL.md",
		);
		expect(fs.readFileSync(skillFile, "utf8")).toBe("# OpenProject");
		expect(
			fs.existsSync(
				path.join(repoPath, ".agents/skills/closo-openproject/plugin.json"),
			),
		).toBe(false);
		expect(hasProjectPluginSkills(repoPath, "closo-openproject")).toBe(true);
	});

	test("rejects traversal in plugin names and bundle paths", () => {
		expect(() => projectPluginSkillsDir(repoPath, "../escape")).toThrow();
		expect(() =>
			installProjectPluginSkills({
				repoPath,
				pluginName: "safe",
				files: new Map([["skills/../../escape.md", Buffer.from("x")]]),
			}),
		).toThrow();
		expect(() =>
			installProjectPluginSkills({
				repoPath,
				pluginName: "safe",
				files: new Map([["skills/../../escape.md", Buffer.from("x")]]),
			}),
		).toThrow();
		expect(fs.existsSync(path.join(path.dirname(repoPath), "escape.md"))).toBe(
			false,
		);
	});

	test("rejects a plugin with no skills directory", () => {
		expect(() =>
			installProjectPluginSkills({
				repoPath,
				pluginName: "skills-only",
				files: new Map([["plugin.json", Buffer.from("{}")]]),
			}),
		).toThrow(/has no skills/);
	});
});
