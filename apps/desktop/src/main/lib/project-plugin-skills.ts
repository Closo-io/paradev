import fs from "node:fs";
import path from "node:path";
import { assertSafeSegment, PluginError } from "@superset/agent-setup";

const SKILLS_PREFIX = "skills/";

function isContained(parent: string, child: string): boolean {
	const relative = path.relative(parent, child);
	return (
		relative === "" ||
		(!relative.startsWith("..") && !path.isAbsolute(relative))
	);
}

export function projectPluginSkillsDir(
	repoPath: string,
	pluginName: string,
): string {
	const safeName = assertSafeSegment(pluginName, "plugin name");
	return path.join(path.resolve(repoPath), ".agents", "skills", safeName);
}

export function hasProjectPluginSkills(
	repoPath: string,
	pluginName: string,
): boolean {
	try {
		const dir = projectPluginSkillsDir(repoPath, pluginName);
		return fs.statSync(dir).isDirectory();
	} catch {
		return false;
	}
}

export function installProjectPluginSkills({
	repoPath,
	pluginName,
	files,
}: {
	repoPath: string;
	pluginName: string;
	files: ReadonlyMap<string, Uint8Array>;
}): { installedSkills: string[]; targetDir: string } {
	const repoStat = fs.statSync(repoPath);
	if (!repoStat.isDirectory()) {
		throw new PluginError(`Project path "${repoPath}" is not a directory.`);
	}
	const targetDir = projectPluginSkillsDir(repoPath, pluginName);
	if (fs.existsSync(targetDir) && fs.lstatSync(targetDir).isSymbolicLink()) {
		throw new PluginError(
			`Refusing to write "${targetDir}": it is a symbolic link.`,
		);
	}

	const skillEntries = [...files.entries()].filter(([filePath]) =>
		filePath.startsWith(SKILLS_PREFIX),
	);
	if (skillEntries.length === 0) {
		throw new PluginError(`Plugin "${pluginName}" has no skills to install.`);
	}

	const skillNames = new Set<string>();
	for (const [filePath, content] of skillEntries) {
		const relative = filePath.slice(SKILLS_PREFIX.length);
		const segments = relative.split("/");
		if (
			!relative ||
			relative.includes("\\") ||
			relative.includes("\0") ||
			segments.some(
				(segment) => !segment || segment === "." || segment === "..",
			)
		) {
			throw new PluginError(
				`Refusing to copy "${filePath}": it escapes the plugin's skills.`,
			);
		}
		const destination = path.join(targetDir, ...segments);
		if (!isContained(targetDir, destination)) {
			throw new PluginError(
				`Refusing to copy "${filePath}" outside the project.`,
			);
		}
		skillNames.add(segments[0] as string);
		fs.mkdirSync(path.dirname(destination), { recursive: true });
		fs.writeFileSync(destination, content);
	}

	return { installedSkills: [...skillNames].sort(), targetDir };
}
