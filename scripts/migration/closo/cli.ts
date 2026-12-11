import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { applyManifest } from "./apply";
import { buildManifest, verifyManifest } from "./manifest";
import type { MigrationManifest } from "./types";

export type CliOptions = {
	projectsDir: string;
	kimiSessionIndex?: string;
	output?: string;
	project?: string;
	limit?: number;
	apply: boolean;
	workspaceId?: string;
	batchId?: string;
	paradevPath?: string;
	paradevArgs?: string[];
	devCli?: boolean;
	replace?: boolean;
};

export function parseCliArgs(argv: string[]): CliOptions {
	const options: CliOptions = {
		projectsDir: "",
		apply: false,
	};
	for (let index = 0; index < argv.length; index++) {
		const argument = argv[index];
		const value = () => {
			const next = argv[++index];
			if (!next) throw new Error(`${argument} requires a value`);
			return next;
		};
		switch (argument) {
			case "--projects-dir":
				options.projectsDir = value();
				break;
			case "--kimi-session-index":
				options.kimiSessionIndex = value();
				break;
			case "--output":
				options.output = value();
				break;
			case "--project":
				options.project = value();
				break;
			case "--limit":
				options.limit = Number(value());
				break;
			case "--dry-run":
				options.apply = false;
				break;
			case "--apply":
				options.apply = true;
				break;
			case "--workspace":
				options.workspaceId = value();
				break;
			case "--batch":
				options.batchId = value();
				break;
			case "--paradev-path":
				options.paradevPath = value();
				break;
			case "--replace":
				options.replace = true;
				break;
			case "--dev-cli":
				options.devCli = true;
				options.paradevPath = "bun";
				options.paradevArgs = ["scripts/dev-cli.ts"];
				break;
			default:
				throw new Error(`Unknown argument: ${argument}`);
		}
	}
	if (!options.projectsDir) throw new Error("--projects-dir is required");
	if (
		options.limit !== undefined &&
		(!Number.isInteger(options.limit) || options.limit < 1)
	) {
		throw new Error("--limit must be a positive integer");
	}
	return options;
}

export async function runCli(options: CliOptions): Promise<void> {
	if (options.apply) {
		if (!options.workspaceId || !options.batchId || !options.paradevPath) {
			throw new Error(
				"--apply requires --workspace, --batch and --paradev-path",
			);
		}
		const summary = await applyManifest({
			manifestPath: options.output ?? "",
			workspaceId: options.workspaceId,
			batchId: options.batchId,
			paradevPath: options.paradevPath,
			paradevArgs: options.paradevArgs,
			replace: options.replace,
			limit: options.limit,
		});
		console.log(JSON.stringify(summary, null, 2));
		return;
	}
	const manifest = await buildManifest(options);
	if (options.output) {
		const output = resolve(options.output);
		await mkdir(dirname(output), { recursive: true });
		await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
	}
	console.log(
		JSON.stringify(
			{ ...manifest.summary, output: options.output ?? null },
			null,
			2,
		),
	);
}

export async function runVerify(output: string): Promise<void> {
	const manifest = JSON.parse(
		await readFile(output, "utf8"),
	) as MigrationManifest;
	const errors = verifyManifest(manifest);
	if (errors.length > 0) {
		console.error(errors.join("\n"));
		throw new Error(`${errors.length} manifest errors`);
	}
	console.log(JSON.stringify({ valid: true, ...manifest.summary }, null, 2));
}
