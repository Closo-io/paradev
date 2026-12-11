import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildManifest, verifyManifest } from "./manifest";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "closo-manifest-"));
	const projectDir = join(root, "-Users-dtareev-Closo-closo-repos");
	await mkdir(
		join(projectDir, "other-root", "subagents", "workflows", "wf_1"),
		{
			recursive: true,
		},
	);
	await writeFile(
		join(projectDir, "root.jsonl"),
		`${JSON.stringify({ type: "user", sessionId: "root-1", cwd: "/repo", timestamp: "2026-01-01T00:00:00Z", message: { content: "Closo root" } })}\n`,
	);
	await writeFile(
		join(projectDir, "other-root", "subagents", "agent-1.jsonl"),
		`${JSON.stringify({ type: "user", sessionId: "root-1", agentId: "agent-1", isSidechain: true, cwd: "/repo" })}\n`,
	);
	await writeFile(
		join(
			projectDir,
			"other-root",
			"subagents",
			"workflows",
			"wf_1",
			"agent-2.jsonl",
		),
		`${JSON.stringify({ type: "user", sessionId: "root-1", agentId: "agent-2", isSidechain: true, cwd: "/repo" })}\n`,
	);
	await writeFile(
		join(projectDir, "other-root", "subagents", "orphan.jsonl"),
		`${JSON.stringify({ type: "user", sessionId: "missing-parent", agentId: "orphan-agent", isSidechain: true })}\n`,
	);
	return { root, projectDir };
}

describe("Closo migration manifest", () => {
	test("uses transcript ids instead of folder names and reports missing parents", async () => {
		const { projectDir } = await fixture();
		const manifest = await buildManifest({ projectsDir: projectDir });

		expect(manifest.summary.total).toBe(4);
		expect(manifest.summary.ready).toBe(3);
		expect(manifest.summary.byRelationType.root).toBe(1);
		expect(manifest.summary.byRelationType.subagent).toBe(2);
		expect(manifest.summary.byRelationType.workflow).toBe(1);
		expect(manifest.summary.needsManualMapping).toBe(1);
		expect(manifest.nodes.map((node) => node.parentId)).toEqual([
			"claude-code:root-1",
			"claude-code:missing-parent",
			"claude-code:root-1",
			null,
		]);
		expect(manifest.nodes.at(-1)?.title).toBe("Closo root");
	});

	test("skips byte-identical duplicate transcripts", async () => {
		const { projectDir } = await fixture();
		const source = join(projectDir, "other-root", "subagents", "agent-1.jsonl");
		const { readFile } = await import("node:fs/promises");
		await writeFile(
			join(projectDir, "other-root", "subagents", "agent-1-copy.jsonl"),
			await readFile(source),
		);
		const manifest = await buildManifest({ projectsDir: projectDir });
		expect(manifest.summary.identicalDuplicates).toBe(1);
		expect(manifest.summary.needsManualMapping).toBe(1);
	});

	test("verifies valid parent links", async () => {
		const { projectDir } = await fixture();
		const manifest = await buildManifest({ projectsDir: projectDir });
		const errors = verifyManifest(manifest);
		expect(errors).toHaveLength(1);
		expect(errors[0]).toContain("Missing parent claude-code:missing-parent");
	});
});
