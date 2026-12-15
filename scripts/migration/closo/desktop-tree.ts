import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { transcriptToArchiveEvents } from "./archive";
import type { MigrationSessionNode } from "./types";

const CLOSO_PROJECT_ID = "686d84d1-d2a5-4635-8a46-eb74d17a1e62";
const INTEGRA_PROJECT_ID = "809e3a10-b211-4dd9-92fe-24c3b967cb14";
const BATCH_ID = "desktop-tree-2026-12-11";

type Business = "Closo" | "AI Integra";

type MapEntry = {
	title: string;
	scope: string;
	reposHint: string;
	desktopId: string;
	business: Business;
};

type DesktopRecord = {
	sessionId: string;
	cliSessionId?: string;
	cwd?: string;
	originCwd?: string;
	title?: string;
	isArchived?: boolean;
	writtenRepositories?: string[];
	displayParentSessionId?: string;
	lineageDetached?: boolean;
	spawnedFrom?: { sessionId?: string };
	lastActivityAt?: number;
	createdAt?: number;
};

export type TreeNode = {
	key: string;
	desktopId: string;
	cliSessionId: string;
	title: string;
	business: Business;
	projectId: string;
	parentKey: string | null;
	topKey: string;
	relationType: "root" | "subagent" | "workflow";
	sourcePath: string;
	sourceAgentId: string | null;
	repositoryPaths: string[];
	updatedAt: number;
};

const UNPARENTED_ROUTES: Record<
	string,
	{ business: Business; parentTitle: string } | "skip"
> = {
	"Namecheap: проверить ответ юристов (3 декабря)": {
		business: "Closo",
		parentTitle: "closo: Серверы и релизы",
	},
	"Plaud данные в Telegram канал": {
		business: "Closo",
		parentTitle: "closo: Маркетинг",
	},
	"Организация хранилища и проектов": {
		business: "Closo",
		parentTitle: "closo: Серверы и релизы",
	},
	"Очистка диска": {
		business: "Closo",
		parentTitle: "closo: Серверы и релизы",
	},
	"Установка плагина Omniroute": {
		business: "Closo",
		parentTitle: "closo: Серверы и релизы",
	},
	"Сессии без проектов: анализ и архивирование": {
		business: "Closo",
		parentTitle: "closo: Карта сессий",
	},
	"Купол резиденции: фильм": {
		business: "AI Integra",
		parentTitle: "integra: Фильмы и презентации",
	},
	"Фильм: сборка v12 (не закончена)": {
		business: "AI Integra",
		parentTitle: "integra: Фильмы и презентации",
	},
	"Презентация: Balance": {
		business: "AI Integra",
		parentTitle: "integra: Balance",
	},
	"Формат хранения визитов пациентов": {
		business: "AI Integra",
		parentTitle: "integra: Платформа Makon",
	},
	"Seikodo: Video": "skip",
	"Ням: тг-бот": "skip",
	"Инициализация проекта tg-news-helper": "skip",
	"Боковой чат": "skip",
};

function parseMapTables(markdown: string): MapEntry[] {
	const entries: MapEntry[] = [];
	const sections: { heading: string; business: Business }[] = [
		{ heading: "## Closo: карта сессий", business: "Closo" },
		{ heading: "## AI Integra: карта сессий", business: "AI Integra" },
	];
	for (const { heading, business } of sections) {
		const start = markdown.indexOf(heading);
		if (start < 0) throw new Error(`Missing section ${heading}`);
		const rest = markdown.slice(start + heading.length);
		const end = rest.search(/\n## /);
		const body = end >= 0 ? rest.slice(0, end) : rest;
		for (const line of body.split("\n")) {
			const match = line.match(
				/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*`(local_[a-f0-9-]+)`\s*\|/,
			);
			if (!match?.[4]) continue;
			entries.push({
				title: match[1]?.trim(),
				scope: match[2]?.trim(),
				reposHint: match[3]?.trim(),
				desktopId: match[4],
				business,
			});
		}
	}
	return entries;
}

function parentOf(record: DesktopRecord): string | null {
	if (record.displayParentSessionId) return record.displayParentSessionId;
	if (record.lineageDetached) return null;
	return record.spawnedFrom?.sessionId ?? null;
}

function normalizeRepoPath(
	raw: string,
	allowedRepos: readonly string[],
): string | null {
	let candidate = raw;
	for (const marker of ["/.worktrees/", "/.claude/worktrees/"]) {
		const idx = candidate.indexOf(marker);
		if (idx >= 0) candidate = candidate.slice(0, idx);
	}
	if (allowedRepos.includes(candidate)) return candidate;
	const base = basename(candidate);
	const match = allowedRepos.find((repo) => basename(repo) === base);
	if (match) return match;
	const prefix = allowedRepos.find(
		(repo) => base.startsWith(`${basename(repo)}-`) && existsSync(candidate),
	);
	return prefix ?? null;
}

async function findTranscript(cliSessionId: string): Promise<string | null> {
	const projectsRoot = join(homedir(), ".claude", "projects");
	const entries = await readdir(projectsRoot, { withFileTypes: true });
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const candidate = join(projectsRoot, entry.name, `${cliSessionId}.jsonl`);
		if (existsSync(candidate)) return candidate;
	}
	return null;
}

export async function buildDesktopTree(
	allowedReposByBusiness: Record<Business, string[]>,
): Promise<{ nodes: TreeNode[]; skipped: string[] }> {
	const claudeMd = await readFile(
		"/Users/dtareev/Closo/closo repos/CLAUDE.md",
		"utf8",
	);
	const mapEntries = parseMapTables(claudeMd);
	const mapByDesktopId = new Map(
		mapEntries.map((entry) => [entry.desktopId, entry]),
	);

	const sessionsRoot = join(
		homedir(),
		"Library",
		"Application Support",
		"Claude",
		"claude-code-sessions",
	);
	const records = new Map<string, DesktopRecord>();
	for (const org of await readdir(sessionsRoot)) {
		const orgDir = join(sessionsRoot, org);
		for (const user of await readdir(orgDir)) {
			const userDir = join(orgDir, user);
			for (const file of await readdir(userDir)) {
				if (!file.startsWith("local_") || !file.endsWith(".json")) continue;
				try {
					const record = JSON.parse(
						await readFile(join(userDir, file), "utf8"),
					) as DesktopRecord;
					records.set(record.sessionId, record);
				} catch {
					// Ignore partial writes from the desktop app.
				}
			}
		}
	}

	const rootOf = (record: DesktopRecord): DesktopRecord => {
		const seen = new Set<string>();
		let current = record;
		while (true) {
			const pid = parentOf(current);
			if (!pid || seen.has(pid)) return current;
			const parent = records.get(pid);
			if (!parent) return current;
			seen.add(pid);
			current = parent;
		}
	};

	const selected: {
		record: DesktopRecord;
		cliSessionId: string;
		business: Business;
		top: MapEntry;
	}[] = [];
	const skipped: string[] = [];

	for (const record of records.values()) {
		const cwd = record.cwd ?? record.originCwd ?? "";
		if (!cwd.startsWith("/Users/dtareev/Closo/closo repos")) continue;
		const { cliSessionId } = record;
		if (!cliSessionId) continue;
		const root = rootOf(record);
		const top = mapByDesktopId.get(root.sessionId);
		if (top) {
			selected.push({ record, cliSessionId, business: top.business, top });
			continue;
		}
		if (record.isArchived) continue;
		const route = UNPARENTED_ROUTES[record.title ?? ""];
		if (route === "skip") {
			skipped.push(record.title ?? record.sessionId);
			continue;
		}
		if (!route) {
			skipped.push(record.title ?? record.sessionId);
			continue;
		}
		const fallbackTop = mapEntries.find(
			(entry) =>
				entry.business === route.business && entry.title === route.parentTitle,
		);
		if (!fallbackTop)
			throw new Error(`Missing fallback top ${route.parentTitle}`);
		selected.push({
			record,
			cliSessionId,
			business: route.business,
			top: fallbackTop,
		});
	}

	const selectedIds = new Set(selected.map((item) => item.record.sessionId));
	const nodes: TreeNode[] = [];
	for (const { record, cliSessionId, business, top } of selected) {
		const sourcePath = await findTranscript(cliSessionId);
		if (!sourcePath) {
			skipped.push(`${record.title} (no transcript ${cliSessionId})`);
			continue;
		}
		const projectId =
			business === "Closo" ? CLOSO_PROJECT_ID : INTEGRA_PROJECT_ID;
		const allowedRepos = allowedReposByBusiness[business];
		const repositoryPaths = [
			...new Set(
				(record.writtenRepositories ?? [])
					.map((repo) => normalizeRepoPath(repo, allowedRepos))
					.filter((repo): repo is string => repo !== null),
			),
		];
		const parentDesktopId = parentOf(record);
		const isTop = record.sessionId === top.desktopId;
		const parentKey =
			!isTop && parentDesktopId && selectedIds.has(parentDesktopId)
				? `desktop:${parentDesktopId}`
				: `desktop:${top.desktopId}`;
		const topKey = `desktop:${top.desktopId}`;
		const key = `desktop:${record.sessionId}`;
		const updatedAt = record.lastActivityAt ?? record.createdAt ?? Date.now();

		nodes.push({
			key,
			desktopId: record.sessionId,
			cliSessionId,
			title: record.title ?? top.title,
			business,
			projectId,
			parentKey: key === parentKey ? null : parentKey,
			topKey,
			relationType: key === parentKey ? "root" : "subagent",
			sourcePath,
			sourceAgentId: null,
			repositoryPaths,
			updatedAt,
		});

		const subagentsDir = join(
			dirname(sourcePath),
			basename(sourcePath, ".jsonl"),
			"subagents",
		);
		if (existsSync(subagentsDir)) {
			const subFiles = (await readdir(subagentsDir, { recursive: true }))
				.map(String)
				.filter(
					(file) =>
						file.endsWith(".jsonl") &&
						(file.startsWith("agent-") || file.includes("/agent-")),
				);
			for (const rel of subFiles) {
				const agentId = basename(rel, ".jsonl");
				const isWorkflow = rel.includes("workflows/");
				const metaPath = join(subagentsDir, `${agentId}.meta.json`);
				let agentTitle = `${isWorkflow ? "Workflow" : "Subagent"}: ${agentId.replace(/^agent-/, "").slice(0, 12)}`;
				if (existsSync(metaPath)) {
					try {
						const meta = JSON.parse(await readFile(metaPath, "utf8")) as {
							description?: string;
						};
						if (meta.description?.trim()) agentTitle = meta.description.trim();
					} catch {
						// Keep fallback title.
					}
				}
				nodes.push({
					key: `agent:${record.sessionId}:${agentId}`,
					desktopId: record.sessionId,
					cliSessionId,
					title: agentTitle,
					business,
					projectId,
					parentKey: key,
					topKey,
					relationType: isWorkflow ? "workflow" : "subagent",
					sourcePath: join(subagentsDir, rel),
					sourceAgentId: agentId,
					repositoryPaths,
					updatedAt,
				});
			}
		}
	}

	const depth = (node: TreeNode): number => {
		let d = 0;
		let cur: TreeNode | undefined = node;
		while (cur?.parentKey) {
			d++;
			cur = nodes.find((item) => item.key === cur?.parentKey);
		}
		return d;
	};
	nodes.sort((a, b) => depth(a) - depth(b) || a.updatedAt - b.updatedAt);
	return { nodes, skipped };
}

type Manifest = {
	pid: number;
	endpoint: string;
	authToken: string;
	organizationId: string;
	startedAt: number;
};

async function liveManifest(): Promise<Manifest> {
	const hostRoot = resolve("paradev-dev-data/host");
	let best: Manifest | null = null;
	for (const org of await readdir(hostRoot)) {
		try {
			const m = JSON.parse(
				await readFile(join(hostRoot, org, "manifest.json"), "utf8"),
			) as Manifest;
			process.kill(m.pid, 0);
			if (!best || m.startedAt > best.startedAt) best = m;
		} catch {
			// Skip stale manifests.
		}
	}
	if (!best) throw new Error("No live dev host found");
	return best;
}

function createTrpc(manifest: Manifest) {
	const call = async <T>(
		proc: string,
		input: unknown,
		type: "query" | "mutation",
	): Promise<T> => {
		const url =
			type === "query"
				? `${manifest.endpoint}/trpc/${proc}?batch=1&input=${encodeURIComponent(JSON.stringify({ "0": { json: input ?? null } }))}`
				: `${manifest.endpoint}/trpc/${proc}?batch=1`;
		const res = await fetch(url, {
			method: type === "query" ? "GET" : "POST",
			headers: {
				authorization: `Bearer ${manifest.authToken}`,
				"content-type": "application/json",
			},
			...(type === "mutation"
				? { body: JSON.stringify({ "0": { json: input } }) }
				: {}),
		});
		const body = (await res.json()) as Array<{
			result?: { data?: { json?: T } };
			error?: { json?: { message?: string } };
		}>;
		const item = body[0];
		if (item?.error) {
			throw new Error(
				`${proc}: ${item.error.json?.message ?? JSON.stringify(item.error)}`,
			);
		}
		return item?.result?.data?.json as T;
	};
	return {
		query: <T>(proc: string, input?: unknown) => call<T>(proc, input, "query"),
		mutate: <T>(proc: string, input: unknown) =>
			call<T>(proc, input, "mutation"),
	};
}

type ProjectRow = { id: string; name: string; repositoryPaths: string[] };
type SessionRow = {
	sessionId: string;
	scopeId: string;
	harnessSessionId: string | null;
	sourceSessionId: string | null;
	sourceAgentId: string | null;
	title: string | null;
	projectId: string | null;
	parentSessionId: string | null;
	repositoryPaths: string[];
	updatedAt: number;
};

export async function applyDesktopTree(options: { dryRun: boolean }) {
	const manifest = await liveManifest();
	const trpc = createTrpc(manifest);
	const projects = await trpc.query<ProjectRow[]>("sessionProjects.list");
	const reposFor = (id: string) =>
		projects.find((project) => project.id === id)?.repositoryPaths ?? [];
	const { nodes, skipped } = await buildDesktopTree({
		Closo: reposFor(CLOSO_PROJECT_ID),
		"AI Integra": reposFor(INTEGRA_PROJECT_ID),
	});

	if (options.dryRun) {
		const byProject = {
			Closo: nodes.filter((node) => node.business === "Closo").length,
			"AI Integra": nodes.filter((node) => node.business === "AI Integra")
				.length,
		};
		return { dryRun: true, total: nodes.length, byProject, skipped };
	}

	const tmp = await mkdtemp(join(tmpdir(), "paradev-desktop-tree-"));
	const keyToSession = new Map<
		string,
		{ sessionId: string; scopeId: string }
	>();
	const workspaceByTop = new Map<string, string>();
	let imported = 0;
	let updated = 0;

	try {
		for (const projectId of [CLOSO_PROJECT_ID, INTEGRA_PROJECT_ID]) {
			const existing = await trpc.query<SessionRow[]>(
				"sessions.listByProject",
				{
					projectId,
					includeUnassigned: true,
				},
			);
			const rememberExisting = (key: string, row: SessionRow) => {
				const prev = keyToSession.get(key);
				if (prev) {
					const prevRow = existing.find(
						(item) => item.sessionId === prev.sessionId,
					);
					if (prevRow?.projectId === projectId) return;
				}
				keyToSession.set(key, {
					sessionId: row.sessionId,
					scopeId: row.scopeId,
				});
			};
			for (const row of existing) {
				if (row.sourceSessionId && row.sourceAgentId) {
					rememberExisting(
						`agent:${row.sourceSessionId}:${row.sourceAgentId}`,
						row,
					);
				} else if (row.harnessSessionId) {
					const match = nodes.find(
						(node) =>
							node.sourceAgentId === null &&
							node.cliSessionId === row.harnessSessionId,
					);
					if (match) {
						rememberExisting(match.key, row);
						workspaceByTop.set(match.topKey, row.scopeId);
					}
				} else if (row.sourceSessionId) {
					const match = nodes.find(
						(node) =>
							node.sourceAgentId === null &&
							node.desktopId === row.sourceSessionId,
					);
					if (match) {
						rememberExisting(match.key, row);
						workspaceByTop.set(match.topKey, row.scopeId);
					}
				}
			}
		}

		for (const node of nodes) {
			const existing = keyToSession.get(node.key);
			if (!existing) continue;
			await trpc.mutate("sessions.organize", {
				workspaceId: existing.scopeId,
				sessionId: existing.sessionId,
				projectId: node.projectId,
				repositoryPaths: node.repositoryPaths,
				title: node.title,
			});
		}

		const orderedNodes = [
			...nodes.filter((node) => node.parentKey === null),
			...nodes.filter((node) => node.parentKey !== null),
		];
		for (const node of orderedNodes) {
			const parent = node.parentKey
				? keyToSession.get(node.parentKey)
				: undefined;
			if (node.parentKey && !parent) {
				throw new Error(
					`Parent not imported yet: ${node.parentKey} for ${node.title}`,
				);
			}
			let scopeId = parent?.scopeId ?? workspaceByTop.get(node.topKey);
			if (!scopeId) {
				const ws = await trpc.mutate<{ workspace: { id: string } }>(
					"workspaces.createSession",
					{ name: node.title },
				);
				scopeId = ws.workspace.id;
				workspaceByTop.set(node.topKey, scopeId);
			}

			const existing = keyToSession.get(node.key);
			if (existing) {
				await trpc.mutate("sessions.organize", {
					workspaceId: existing.scopeId,
					sessionId: existing.sessionId,
					projectId: node.projectId,
					parentSessionId: node.parentKey ? parent?.sessionId : null,
					repositoryPaths: node.repositoryPaths,
					title: node.title,
				});
				updated++;
				continue;
			}

			const content = await readFile(node.sourcePath);
			const contentHash = createHash("sha256").update(content).digest("hex");
			const sessionId = `archive-${createHash("sha256").update(node.key).digest("hex").slice(0, 32)}`;
			const migrationNode: MigrationSessionNode = {
				id: node.key,
				source: "claude-code",
				sourceSessionId: node.desktopId,
				sourceAgentId: node.sourceAgentId,
				nativeSessionId: node.sourceAgentId ? null : node.cliSessionId,
				parentId: node.parentKey,
				relationType: node.relationType,
				sourcePath: node.sourcePath,
				contentHash,
				workdir: null,
				title: node.title,
				createdAt: null,
				updatedAt: new Date(node.updatedAt).toISOString(),
			};
			const events = await transcriptToArchiveEvents(migrationNode);
			if (events.length === 0) continue;
			const archivePath = join(tmp, `${sessionId}.json`);
			await writeFile(archivePath, JSON.stringify(events), "utf8");
			await trpc.mutate("sessions.importArchive", {
				workspaceId: scopeId,
				sessionId,
				harness: "claude-acp",
				...(node.sourceAgentId ? {} : { harnessSessionId: node.cliSessionId }),
				title: node.title,
				hierarchy: {
					...(parent ? { parentSessionId: parent.sessionId } : {}),
					relationType: node.relationType,
					source: "claude-code",
					sourceSessionId: node.desktopId,
					...(node.sourceAgentId ? { sourceAgentId: node.sourceAgentId } : {}),
					importBatchId: BATCH_ID,
					sourcePath: node.sourcePath,
					contentHash,
				},
				projectId: node.projectId,
				repositoryPaths: node.repositoryPaths,
				updatedAt: node.updatedAt,
				events,
			});
			keyToSession.set(node.key, { sessionId, scopeId });
			imported++;
		}
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}

	return { dryRun: false, total: nodes.length, imported, updated, skipped };
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const dryRun = !process.argv.includes("--apply");
	const result = await applyDesktopTree({ dryRun });
	console.log(JSON.stringify(result, null, 2));
}
