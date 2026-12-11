import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";

export type TranscriptMetadata = {
	sessionId: string | null;
	agentId: string | null;
	cwd: string | null;
	createdAt: string | null;
	updatedAt: string | null;
	title: string | null;
};

export function textFromContent(content: unknown): string | null {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return null;
	for (const item of content) {
		if (
			item &&
			typeof item === "object" &&
			"type" in item &&
			item.type === "text" &&
			"text" in item &&
			typeof item.text === "string"
		) {
			return item.text;
		}
	}
	return null;
}

export async function readTranscriptMetadata(
	sourcePath: string,
): Promise<TranscriptMetadata> {
	const metadata: TranscriptMetadata = {
		sessionId: null,
		agentId: null,
		cwd: null,
		createdAt: null,
		updatedAt: null,
		title: null,
	};
	const input = createReadStream(sourcePath, { encoding: "utf8" });
	const lines = createInterface({ input, crlfDelay: Infinity });

	for await (const line of lines) {
		if (!line.trim()) continue;
		let record: Record<string, unknown>;
		try {
			record = JSON.parse(line) as Record<string, unknown>;
		} catch {
			continue;
		}
		if (typeof record.sessionId === "string")
			metadata.sessionId = record.sessionId;
		if (typeof record.agentId === "string") metadata.agentId = record.agentId;
		if (!metadata.cwd && typeof record.cwd === "string")
			metadata.cwd = record.cwd;
		if (typeof record.timestamp === "string") {
			metadata.createdAt ??= record.timestamp;
			metadata.updatedAt = record.timestamp;
		}
		if (!metadata.title && record.type === "user") {
			const message = record.message as { content?: unknown } | undefined;
			const text = textFromContent(message?.content)?.trim();
			if (text) metadata.title = text.slice(0, 160);
		}
	}
	return metadata;
}

export async function readKimiTitles(
	indexPath: string,
): Promise<Map<string, string>> {
	const titles = new Map<string, string>();
	let input: string;
	try {
		input = await readFile(indexPath, "utf8");
	} catch {
		return titles;
	}
	for (const line of input.split("\n")) {
		if (!line.trim()) continue;
		const entry = JSON.parse(line) as { sessionDir?: string };
		if (!entry.sessionDir) continue;
		try {
			const state = JSON.parse(
				await readFile(`${entry.sessionDir}/state.json`, "utf8"),
			) as {
				title?: string;
				custom?: { imported_source_path?: string };
			};
			if (state.custom?.imported_source_path && state.title) {
				titles.set(state.custom.imported_source_path, state.title);
			}
		} catch {}
	}
	return titles;
}
