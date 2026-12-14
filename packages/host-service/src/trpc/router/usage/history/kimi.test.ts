import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectKimiEntries } from "./kimi";
import type { UsageLogEntry } from "./parse";
import { matchModelRate } from "./pricing";

const home = mkdtempSync(join(tmpdir(), "kimi-history-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));

const now = Date.now();
const sessionDir = join(
	home,
	"sessions",
	"wm_workspace",
	"session_11111111-2222-3333-4444-555555555555",
);

mkdirSync(join(sessionDir, "agents", "agent-0"), { recursive: true });
writeFileSync(
	join(sessionDir, "state.json"),
	JSON.stringify({ cwd: "/tmp/kimi-proj", title: "Fix Kimi usage rings" }),
);

const turn = (
	time: number,
	inputOther: number,
	cached: number,
	output: number,
) =>
	JSON.stringify({
		type: "usage.record",
		agentId: "agent-0",
		model: "kimi-code/kimi-for-coding",
		usageScope: "turn",
		usage: {
			inputOther,
			output,
			inputCacheRead: cached,
			inputCacheCreation: 0,
		},
		time,
	});

writeFileSync(
	join(sessionDir, "agents", "agent-0", "wire.jsonl"),
	[
		JSON.stringify({
			type: "context.append_message",
			agentId: "agent-0",
			time: now - 1000,
			message: {
				role: "user",
				content: "<system-reminder>ignore</system-reminder>",
			},
		}),
		JSON.stringify({
			type: "context.append_message",
			agentId: "agent-0",
			time: now - 900,
			message: {
				role: "user",
				content: [{ type: "text", text: "Add Kimi Code to usage graphs" }],
			},
		}),
		turn(now - 800, 1000, 2000, 50),
		turn(now - 700, 300, 2400, 60),
		turn(now - 700, 300, 2400, 60),
		JSON.stringify({
			type: "usage.record",
			agentId: "agent-0",
			model: "kimi-code/kimi-for-coding",
			usageScope: "session",
			usage: { inputOther: 99999, output: 9999, inputCacheRead: 99999 },
			time: now - 600,
		}),
	].join("\n") + "\n",
);

describe("collectKimiEntries", () => {
	test("collects per-step turn deltas, skips cumulative scopes and duplicates, and labels sessions", async () => {
		const out: UsageLogEntry[] = [];
		const labels = new Map<string, string>();
		const scanned = await collectKimiEntries(30, 0, out, labels, home);
		expect(scanned).toBe(1);
		expect(out).toHaveLength(2);
		expect(out[0]).toEqual({
			agent: "kimi",
			model: "kimi-code/kimi-for-coding",
			timestampMs: now - 800,
			cwd: "/tmp/kimi-proj",
			sessionId: "session_11111111-2222-3333-4444-555555555555",
			uncachedInput: 1000,
			cachedInput: 2000,
			cacheWrite5m: 0,
			cacheWrite1h: 0,
			output: 50,
			reasoningOutput: 0,
		});
		expect(out[1]?.cachedInput).toBe(2400);
		expect(labels.get("session_11111111-2222-3333-4444-555555555555")).toBe(
			"Add Kimi Code to usage graphs",
		);
	});
});

describe("matchModelRate for kimi", () => {
	test("prices vendor-qualified Kimi coding models without crashing", () => {
		const rate = matchModelRate("kimi", "kimi-code/kimi-for-coding");
		expect(rate).toMatchObject({
			inputPerM: 0.6,
			outputPerM: 2.5,
			approximate: false,
		});
	});
});
