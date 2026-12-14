/**
 * Kimi Code token history from `$KIMI_CODE_HOME/sessions/<ws>/<sid>/agents/<agent>/wire.jsonl`.
 *
 * `usage.record` lines with `usageScope: "turn"` carry the per-step delta and
 * match `step.end.usage` exactly; `session` and `prediction` scopes are
 * cumulative or estimates and are skipped. Resumed or forked sessions can
 * rewrite records, so entries dedupe on session + agent + time + model +
 * output + cache-read tokens.
 */
import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { kimiCodeHome } from "../kimi-quota";
import { collectLogFiles } from "./logs";
import type { UsageLogEntry } from "./parse";
import { forEachLine, num, toSessionLabel } from "./parse";

interface KimiWireLine {
	type?: string;
	agentId?: string;
	model?: string;
	usageScope?: string;
	time?: number;
	usage?: {
		inputOther?: number;
		output?: number;
		inputCacheRead?: number;
		inputCacheCreation?: number;
	};
	message?: {
		role?: string;
		origin?: string;
		content?: string | Array<{ type?: string; text?: string }>;
	};
}

interface SessionMeta {
	cwd: string | null;
	title: string | null;
}

function userMessageText(
	content: string | Array<{ type?: string; text?: string }> | undefined,
): string | null {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return null;
	for (const block of content) {
		if (block?.type === "text" && typeof block.text === "string")
			return block.text;
	}
	return null;
}

function sessionDirForWire(path: string): string {
	const agentDir = dirname(path);
	return basename(dirname(agentDir)) === "agents"
		? dirname(dirname(agentDir))
		: dirname(agentDir);
}

async function readSessionMeta(sessionDir: string): Promise<SessionMeta> {
	try {
		const raw = JSON.parse(
			await readFile(join(sessionDir, "state.json"), "utf8"),
		) as { cwd?: unknown; title?: unknown; customTitle?: unknown };
		return {
			cwd: typeof raw.cwd === "string" && raw.cwd ? raw.cwd : null,
			title:
				(typeof raw.customTitle === "string" && raw.customTitle.trim()) ||
				(typeof raw.title === "string" && raw.title.trim()) ||
				null,
		};
	} catch {
		return { cwd: null, title: null };
	}
}

export async function collectKimiEntries(
	days: number,
	cutoffMs: number,
	out: UsageLogEntry[],
	sessionLabels?: Map<string, string>,
	home = kimiCodeHome(),
): Promise<number> {
	const files = await collectLogFiles(join(home, "sessions"), days + 1);
	const seen = new Set<string>();
	const metaBySessionDir = new Map<string, Promise<SessionMeta>>();
	const pending: Array<{
		sessionDir: string;
		sessionId: string;
		entry: UsageLogEntry;
	}> = [];

	for (const file of files) {
		const sessionDir = sessionDirForWire(file.path);
		const sessionId = basename(sessionDir);
		let wantLabel = sessionLabels ? !sessionLabels.has(sessionId) : false;

		await forEachLine(file.path, (line) => {
			const isUsage = line.includes('"usage.record"');
			const isUser = wantLabel && line.includes('"context.append_message"');
			if (!isUsage && !isUser) return;
			let parsed: KimiWireLine;
			try {
				parsed = JSON.parse(line);
			} catch {
				return;
			}

			if (
				isUser &&
				parsed.type === "context.append_message" &&
				parsed.message?.role === "user"
			) {
				const label = toSessionLabel(userMessageText(parsed.message.content));
				if (label) {
					sessionLabels?.set(sessionId, label);
					wantLabel = false;
				}
			}

			if (!isUsage || parsed.type !== "usage.record") return;
			const scope = parsed.usageScope ?? "turn";
			if (scope !== "turn" || !parsed.usage) return;
			const timestampMs = parsed.time;
			if (
				typeof timestampMs !== "number" ||
				!Number.isFinite(timestampMs) ||
				timestampMs < cutoffMs
			) {
				return;
			}
			const usage = parsed.usage;
			const model =
				typeof parsed.model === "string" && parsed.model
					? parsed.model
					: "unknown";
			const output = num(usage.output);
			const cachedInput = num(usage.inputCacheRead);
			const agentId =
				typeof parsed.agentId === "string" ? parsed.agentId : "main";
			const dedupeKey = `${sessionId}|${agentId}|${timestampMs}|${model}|${output}|${cachedInput}`;
			if (seen.has(dedupeKey)) return;
			seen.add(dedupeKey);

			pending.push({
				sessionDir,
				sessionId,
				entry: {
					agent: "kimi",
					model,
					timestampMs,
					cwd: null,
					sessionId,
					// Kimi's inputOther excludes cached reads and cache writes.
					uncachedInput: num(usage.inputOther),
					cachedInput,
					cacheWrite5m: num(usage.inputCacheCreation),
					cacheWrite1h: 0,
					output,
					reasoningOutput: 0,
				},
			});
		});
	}

	for (const { sessionDir, sessionId, entry } of pending) {
		let metaPromise = metaBySessionDir.get(sessionDir);
		if (!metaPromise) {
			metaPromise = readSessionMeta(sessionDir);
			metaBySessionDir.set(sessionDir, metaPromise);
		}
		const meta = await metaPromise;
		entry.cwd = meta.cwd;
		if (meta.title && !sessionLabels?.get(sessionId)) {
			sessionLabels?.set(sessionId, toSessionLabel(meta.title) ?? meta.title);
		}
		out.push(entry);
	}
	return files.length;
}
