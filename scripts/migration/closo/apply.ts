import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import { archiveSessionId, transcriptToArchiveEvents } from "./archive";
import type { MigrationManifest, MigrationSessionNode } from "./types";

const execFileAsync = promisify(execFile);

export type ApplyOptions = {
	manifestPath: string;
	workspaceId: string;
	batchId: string;
	paradevPath: string;
	paradevArgs?: string[];
	limit?: number;
	replace?: boolean;
};

function hierarchyArguments(
	node: MigrationSessionNode,
	batchId: string,
	parentSessionId?: string,
): string[] {
	return [
		...(parentSessionId ? ["--parent-session", parentSessionId] : []),
		"--relation",
		node.relationType,
		"--source",
		node.source,
		"--source-session",
		node.sourceSessionId,
		...(node.sourceAgentId ? ["--source-agent", node.sourceAgentId] : []),
		"--import-batch",
		batchId,
		"--source-path",
		node.sourcePath,
		"--content-hash",
		node.contentHash,
	];
}

function parseOutput(stdout: string): {
	sessionId: string;
	imported?: boolean;
} {
	const start = stdout.indexOf("{");
	const end = stdout.lastIndexOf("}");
	if (start < 0 || end < start)
		throw new Error(`Unexpected CLI output: ${stdout}`);
	return JSON.parse(stdout.slice(start, end + 1)) as {
		sessionId: string;
		imported?: boolean;
	};
}

function parseSessionList(
	stdout: string,
): { sessionId: string; harnessSessionId: string | null }[] {
	const start = stdout.indexOf("[");
	const end = stdout.lastIndexOf("]");
	if (start < 0 || end < start)
		throw new Error(`Unexpected CLI output: ${stdout}`);
	return JSON.parse(stdout.slice(start, end + 1)) as {
		sessionId: string;
		harnessSessionId: string | null;
	}[];
}

export async function applyManifest(options: ApplyOptions) {
	const manifest = JSON.parse(
		await readFile(options.manifestPath, "utf8"),
	) as MigrationManifest;
	const selected = manifest.nodes.slice(0, options.limit ?? 20);
	const sessionIds = new Map<string, string>();
	const { stdout: existingOutput } = await execFileAsync(options.paradevPath, [
		...(options.paradevArgs ?? []),
		"--json",
		"sessions",
		"list",
		"--local",
		"--workspace",
		options.workspaceId,
	]);
	const existingSessions = parseSessionList(existingOutput);
	const existingNativeIds = new Map(
		existingSessions
			.filter((session) => session.harnessSessionId)
			.map((session) => [session.harnessSessionId, session.sessionId]),
	);
	const existingArchiveIds = new Set(
		existingSessions
			.filter((session) => session.sessionId.startsWith("archive-"))
			.map((session) => session.sessionId),
	);
	const archiveDir = resolve(dirname(options.manifestPath), "archive-events");
	await mkdir(archiveDir, { recursive: true });
	const summary = {
		importedRoots: 0,
		importedChildren: 0,
		alreadyPresent: 0,
	};

	for (const node of selected) {
		const parentSessionId = node.parentId
			? sessionIds.get(node.parentId)
			: undefined;
		if (node.parentId && !parentSessionId) {
			throw new Error(`Parent has not been imported: ${node.parentId}`);
		}
		const hierarchy = hierarchyArguments(
			node,
			options.batchId,
			parentSessionId,
		);
		if (node.relationType === "root") {
			if (!node.nativeSessionId)
				throw new Error(`Missing native id: ${node.id}`);
			const existingSessionId = existingNativeIds.get(node.nativeSessionId);
			if (existingSessionId) {
				sessionIds.set(node.id, existingSessionId);
				summary.alreadyPresent++;
				continue;
			}
			const { stdout } = await execFileAsync(options.paradevPath, [
				...(options.paradevArgs ?? []),
				"--json",
				"sessions",
				"import",
				"--local",
				"--workspace",
				options.workspaceId,
				"--agent",
				"claude",
				"--native-session",
				node.nativeSessionId,
				...hierarchy,
			]);
			const result = parseOutput(stdout);
			sessionIds.set(node.id, result.sessionId);
			summary.importedRoots++;
			continue;
		}

		const sessionId = archiveSessionId(node.id);
		if (existingArchiveIds.has(sessionId) && !options.replace) {
			sessionIds.set(node.id, sessionId);
			summary.alreadyPresent++;
			continue;
		}
		const events = await transcriptToArchiveEvents(node);
		const archivePath = resolve(archiveDir, `${sessionId}.json`);
		await writeFile(archivePath, JSON.stringify(events), "utf8");
		const { stdout } = await execFileAsync(options.paradevPath, [
			...(options.paradevArgs ?? []),
			"--json",
			"sessions",
			"import-archive",
			"--local",
			"--workspace",
			options.workspaceId,
			"--session",
			sessionId,
			"--harness",
			"claude-acp",
			...(node.title ? ["--title", node.title] : []),
			"--archive-path",
			archivePath,
			...(options.replace ? ["--replace"] : []),
			...hierarchy,
		]);
		const result = parseOutput(stdout);
		sessionIds.set(node.id, result.sessionId);
		if (result.imported === false) summary.alreadyPresent++;
		else summary.importedChildren++;
	}
	return { ...summary, total: selected.length, batchId: options.batchId };
}
