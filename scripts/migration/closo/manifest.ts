import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { readKimiTitles, readTranscriptMetadata } from "./transcript";
import {
	type MigrationManifest,
	type MigrationRelationType,
	type MigrationSessionNode,
	sessionNodeId,
	type UnresolvedSession,
} from "./types";

export type BuildManifestOptions = {
	project?: string;
	projectsDir: string;
	kimiSessionIndex?: string;
	limit?: number;
};

const RELATION_TYPES: MigrationRelationType[] = [
	"root",
	"fork",
	"subagent",
	"workflow",
	"continuation",
	"archive",
];

async function transcriptFiles(
	projectsDir: string,
	project: string,
): Promise<string[]> {
	const entries = await readdir(projectsDir, {
		recursive: true,
		withFileTypes: true,
	});
	return entries
		.filter(
			(entry) =>
				entry.isFile() &&
				entry.name.endsWith(".jsonl") &&
				entry.parentPath.toLowerCase().includes(project.toLowerCase()),
		)
		.map((entry) => join(entry.parentPath, entry.name))
		.sort();
}

export async function buildManifest(
	options: BuildManifestOptions,
): Promise<MigrationManifest> {
	const project = options.project ?? "Closo";
	const projectsDir = resolve(options.projectsDir);
	const titles = options.kimiSessionIndex
		? await readKimiTitles(options.kimiSessionIndex)
		: new Map<string, string>();
	const files = await transcriptFiles(projectsDir, project);
	const selected = options.limit ? files.slice(0, options.limit) : files;
	const nodes: MigrationSessionNode[] = [];
	const unresolved: UnresolvedSession[] = [];
	const ids = new Map<string, string>();
	let identicalDuplicates = 0;

	for (const sourcePath of selected) {
		const metadata = await readTranscriptMetadata(sourcePath);
		const relationType: MigrationRelationType = sourcePath.includes(
			"/subagents/workflows/",
		)
			? "workflow"
			: sourcePath.includes("/subagents/")
				? "subagent"
				: "root";
		if (!metadata.sessionId) {
			unresolved.push({
				sourcePath,
				reason: "missing_session_id",
				parentId: null,
			});
			continue;
		}
		if (relationType !== "root" && !metadata.agentId) {
			unresolved.push({
				sourcePath,
				reason: "missing_agent_id",
				parentId: sessionNodeId(metadata.sessionId, null),
			});
			continue;
		}
		const id = sessionNodeId(metadata.sessionId, metadata.agentId);
		const content = await readFile(sourcePath);
		const contentHash = createHash("sha256").update(content).digest("hex");
		const existingPath = ids.get(id);
		if (existingPath !== undefined) {
			const existingContent = await readFile(existingPath);
			const existingHash = createHash("sha256")
				.update(existingContent)
				.digest("hex");
			if (existingHash === contentHash) {
				identicalDuplicates++;
			} else {
				unresolved.push({ sourcePath, reason: "duplicate_id", parentId: id });
			}
			continue;
		}
		ids.set(id, sourcePath);
		nodes.push({
			id,
			source: "claude-code",
			sourceSessionId: metadata.sessionId,
			sourceAgentId: metadata.agentId,
			nativeSessionId: relationType === "root" ? metadata.sessionId : null,
			parentId:
				relationType === "root"
					? null
					: sessionNodeId(metadata.sessionId, null),
			relationType,
			sourcePath,
			contentHash,
			workdir: metadata.cwd,
			title:
				titles.get(sourcePath) ??
				metadata.title ??
				(relationType === "root" ? basename(sourcePath, ".jsonl") : null),
			createdAt: metadata.createdAt,
			updatedAt: metadata.updatedAt,
		});
	}

	const knownIds = new Set(nodes.map((node) => node.id));
	for (const node of nodes) {
		if (node.parentId && !knownIds.has(node.parentId)) {
			unresolved.push({
				sourcePath: node.sourcePath,
				reason: "missing_parent",
				parentId: node.parentId,
			});
		}
	}
	const byRelationType = Object.fromEntries(
		RELATION_TYPES.map((relationType) => [
			relationType,
			nodes.filter((node) => node.relationType === relationType).length,
		]),
	) as Record<MigrationRelationType, number>;

	return {
		version: 1,
		project,
		generatedAt: new Date().toISOString(),
		nodes,
		unresolved,
		summary: {
			total: nodes.length,
			ready: nodes.filter(
				(node) => !node.parentId || knownIds.has(node.parentId),
			).length,
			needsManualMapping: unresolved.length,
			identicalDuplicates,
			byRelationType,
		},
	};
}

export function verifyManifest(manifest: MigrationManifest): string[] {
	const errors: string[] = [];
	const ids = new Set<string>();
	for (const node of manifest.nodes) {
		if (ids.has(node.id)) errors.push(`Duplicate node id: ${node.id}`);
		ids.add(node.id);
		if (!/^[a-f0-9]{64}$/.test(node.contentHash)) {
			errors.push(`Invalid content hash: ${node.sourcePath}`);
		}
	}
	for (const node of manifest.nodes) {
		if (node.parentId && !ids.has(node.parentId)) {
			errors.push(`Missing parent ${node.parentId}: ${node.sourcePath}`);
		}
	}
	return errors;
}
