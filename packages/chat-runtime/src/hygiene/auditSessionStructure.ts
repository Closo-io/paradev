import type { ChatSessionRow } from "../db";
import {
	canonicalizeSessionFamilies,
	isBoilerplateSessionTitle,
} from "../projection/sessionCanonicalization";

export const DEFAULT_MAX_SESSION_TITLE_LENGTH = 45;
export const DEFAULT_MAX_SESSION_DEPTH = 3;

export type SessionAuditRisk = "safe" | "needs_approval";

export type SessionAuditProposal = {
	sessionId: string;
	action: "rename" | "reparent" | "archive";
	currentTitle: string | null;
	suggestedTitle?: string;
	currentParentId?: string | null;
	suggestedParentId?: string | null;
	reason: string;
	confidence: number;
	risk: SessionAuditRisk;
};

export type ProjectMapEntry = {
	label: string;
	keywords: string[];
	repositories: string[];
};

const UUID_TITLE_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEST_TITLE_PATTERN = /^(тест|test|test chat|новый чат|new chat)$/i;

export function isUnhelpfulSessionTitle(
	title: string | null | undefined,
): boolean {
	const trimmed = title?.trim();
	if (!trimmed) return true;
	return (
		isBoilerplateSessionTitle(trimmed) ||
		UUID_TITLE_PATTERN.test(trimmed) ||
		TEST_TITLE_PATTERN.test(trimmed)
	);
}

export function parseProjectMap(markdown: string): ProjectMapEntry[] {
	const entries: ProjectMapEntry[] = [];
	for (const rawLine of markdown.split(/\r?\n/)) {
		const bullet = rawLine.trim().match(/^[-*]\s+(.+)$/);
		if (!bullet) continue;
		const content = (bullet[1] ?? "")
			.replace(/\*\*/g, "")
			.replace(/`/g, "")
			.trim();
		const colon = content.indexOf(":");
		if (colon <= 0) continue;
		const label = content.slice(0, colon).trim();
		if (!label || label.length > 40) continue;
		const rest = content.slice(colon + 1);
		const repoMatch = rest.match(/repos?(?:itories)?\s*:\s*([^;)]+)/i);
		const repositories = repoMatch
			? (repoMatch[1] ?? "")
					.split(/[,\s]+/)
					.map((repo) => repo.trim().toLowerCase())
					.filter(Boolean)
			: [];
		const keywords = rest
			.replace(/repos?(?:itories)?\s*:[^;)]+/gi, " ")
			.split(/[\s,;.()/:]+/)
			.map((word) => word.trim().toLowerCase())
			.filter((word) => word.length >= 4);
		entries.push({
			label,
			keywords: [...new Set(keywords)],
			repositories: [...new Set(repositories)],
		});
	}
	return entries;
}

function repoBasename(repoPath: string): string {
	const parts = repoPath.replace(/\/+$/, "").split("/");
	return (parts.at(-1) ?? repoPath).toLowerCase();
}

export function shortenSessionTitle(
	title: string,
	maxLength = DEFAULT_MAX_SESSION_TITLE_LENGTH,
): string | null {
	const trimmed = title.trim();
	if (trimmed.length <= maxLength) return null;
	const slice = trimmed.slice(0, maxLength - 1);
	const lastSpace = slice.lastIndexOf(" ");
	const cut =
		lastSpace >= Math.floor(maxLength * 0.5)
			? slice.slice(0, lastSpace)
			: slice;
	return `${cut.trimEnd()}…`;
}

export function deriveSessionTitle(
	rawText: string,
	options: { businessPrefix?: string; parentTitle?: string | null } = {},
): string | null {
	const cleaned = rawText
		.replace(/^continue the work from[^\n]*\n+/i, "")
		.replace(/^background \(from[^\n]*\)\n+/i, "")
		.split(/\n+/)
		.map((line) => line.trim())
		.find((line) => line.length > 0 && !line.startsWith("```"));
	if (!cleaned || TEST_TITLE_PATTERN.test(cleaned)) return null;
	const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
	const existingPrefix = firstSentence.match(/^([^:]{1,24}):\s*(.+)$/);
	let candidate: string;
	if (existingPrefix) {
		candidate = `${(existingPrefix[1] ?? "").trim()}: ${(existingPrefix[2] ?? "").trim()}`;
	} else {
		const parentPrefix = options.parentTitle?.split(":")[0]?.trim();
		const prefix =
			parentPrefix && parentPrefix.length <= 24
				? parentPrefix
				: options.businessPrefix?.trim();
		const topic = firstSentence.replace(/[.!?]+$/, "");
		candidate = prefix ? `${prefix}: ${topic}` : topic;
	}
	return shortenSessionTitle(candidate) ?? candidate;
}

function isMapRootTitle(
	title: string | null,
	entries: readonly ProjectMapEntry[],
): boolean {
	if (!title) return false;
	const prefix = title.split(":")[0]?.trim().toLowerCase();
	return Boolean(
		prefix && entries.some((entry) => entry.label.toLowerCase() === prefix),
	);
}

function matchMapEntry(
	row: ChatSessionRow,
	entries: readonly ProjectMapEntry[],
): { entry: ProjectMapEntry; risk: SessionAuditRisk } | null {
	const repos = new Set(
		row.repositoryPaths.flatMap((repo) => [
			repo.toLowerCase(),
			repoBasename(repo),
		]),
	);
	const repoMatches = entries.filter((entry) =>
		entry.repositories.some((repo) => repos.has(repo)),
	);
	const [repoMatch] = repoMatches;
	if (repoMatches.length === 1 && repoMatch)
		return { entry: repoMatch, risk: "safe" };
	const haystack = `${row.title ?? ""} ${row.customTitle ?? ""}`.toLowerCase();
	const keywordMatches = entries.filter((entry) =>
		[entry.label.toLowerCase(), ...entry.keywords].some(
			(keyword) => keyword.length >= 4 && haystack.includes(keyword),
		),
	);
	const [keywordMatch] = keywordMatches;
	if (repoMatches.length === 0 && keywordMatches.length === 1 && keywordMatch) {
		return { entry: keywordMatch, risk: "needs_approval" };
	}
	return null;
}

export function auditSessionStructure(input: {
	projectId: string;
	repositoryPaths?: readonly string[];
	sessions: readonly ChatSessionRow[];
	rules?: {
		businessPrefix?: string;
		mapMarkdown?: string;
		customInstructions?: string;
	};
	leadSessionId?: string | null;
	maxTitleLength?: number;
	maxDepth?: number;
	firstMessageOf?: (row: ChatSessionRow) => string | null;
	hasUserMessages?: (row: ChatSessionRow) => boolean;
}): SessionAuditProposal[] {
	const { sessions, leadSessionId } = input;
	const maxTitleLength =
		input.maxTitleLength ?? DEFAULT_MAX_SESSION_TITLE_LENGTH;
	const maxDepth = input.maxDepth ?? DEFAULT_MAX_SESSION_DEPTH;
	const { rows } = canonicalizeSessionFamilies(sessions, { leadSessionId });
	const byId = new Map(rows.map((row) => [row.sessionId, row]));
	const activeRows = rows.filter((row) => row.relationType !== "archive");
	const activeById = new Map(activeRows.map((row) => [row.sessionId, row]));
	const childrenByParent = new Map<string, string[]>();
	for (const row of activeRows) {
		if (row.parentSessionId && activeById.has(row.parentSessionId)) {
			const list = childrenByParent.get(row.parentSessionId) ?? [];
			list.push(row.sessionId);
			childrenByParent.set(row.parentSessionId, list);
		}
	}
	const roots = activeRows.filter(
		(row) => !row.parentSessionId || !activeById.has(row.parentSessionId),
	);
	const mapEntries = parseProjectMap(input.rules?.mapMarkdown ?? "");
	const rootByLabel = new Map<string, ChatSessionRow>();
	for (const root of roots) {
		const prefix = root.title?.split(":")[0]?.trim().toLowerCase();
		if (prefix && !rootByLabel.has(prefix)) rootByLabel.set(prefix, root);
	}

	const depthOf = (row: ChatSessionRow): number => {
		const visited = new Set([row.sessionId]);
		let depth = 1;
		let current = row;
		while (current.parentSessionId) {
			const parent = activeById.get(current.parentSessionId);
			if (!parent || visited.has(parent.sessionId)) break;
			visited.add(parent.sessionId);
			depth += 1;
			current = parent;
		}
		return depth;
	};

	const proposals: SessionAuditProposal[] = [];
	for (const row of activeRows) {
		if (row.sessionKind === "project_lead" || row.sessionId === leadSessionId)
			continue;
		const currentTitle = row.title?.trim() || null;
		const hasChildren = (childrenByParent.get(row.sessionId)?.length ?? 0) > 0;
		const hasMessages = input.hasUserMessages?.(row) ?? true;

		if (!hasMessages && !hasChildren && isUnhelpfulSessionTitle(currentTitle)) {
			proposals.push({
				sessionId: row.sessionId,
				action: "archive",
				currentTitle,
				reason:
					"Empty test or technical stub session without messages or children",
				confidence: 0.98,
				risk: "safe",
			});
			continue;
		}

		const parent = row.parentSessionId
			? byId.get(row.parentSessionId)
			: undefined;
		if (row.parentSessionId && (!parent || parent.relationType === "archive")) {
			const match = matchMapEntry(row, mapEntries);
			const targetRoot = match
				? rootByLabel.get(match.entry.label.toLowerCase())
				: undefined;
			proposals.push({
				sessionId: row.sessionId,
				action: "reparent",
				currentTitle,
				currentParentId: row.parentSessionId,
				suggestedParentId: targetRoot?.sessionId ?? null,
				reason: targetRoot
					? `Parent session is archived or missing; move under "${targetRoot.title}"`
					: "Parent session is archived or missing; promote to root",
				confidence: targetRoot ? 0.9 : 0.8,
				risk: match?.risk === "needs_approval" ? "needs_approval" : "safe",
			});
			continue;
		}

		if (depthOf(row) > maxDepth) {
			const visited = new Set([row.sessionId]);
			let current = row;
			while (depthOf(current) > maxDepth && current.parentSessionId) {
				const next = activeById.get(current.parentSessionId);
				if (!next || visited.has(next.sessionId)) break;
				visited.add(next.sessionId);
				current = next;
			}
			if (current.sessionId !== row.sessionId) {
				proposals.push({
					sessionId: row.sessionId,
					action: "reparent",
					currentTitle,
					currentParentId: row.parentSessionId,
					suggestedParentId: current.sessionId,
					reason: `Nesting exceeds ${maxDepth} levels; lift under "${current.title ?? current.sessionId}"`,
					confidence: 0.95,
					risk: "safe",
				});
				continue;
			}
		}

		if (!row.parentSessionId && !isMapRootTitle(currentTitle, mapEntries)) {
			const match = matchMapEntry(row, mapEntries);
			const targetRoot = match
				? rootByLabel.get(match.entry.label.toLowerCase())
				: undefined;
			if (match && targetRoot && targetRoot.sessionId !== row.sessionId) {
				proposals.push({
					sessionId: row.sessionId,
					action: "reparent",
					currentTitle,
					currentParentId: null,
					suggestedParentId: targetRoot.sessionId,
					reason: `Matches top-level project "${match.entry.label}" by ${match.risk === "safe" ? "repository" : "keywords"}`,
					confidence: match.risk === "safe" ? 0.95 : 0.75,
					risk: match.risk,
				});
			}
		}

		if (isUnhelpfulSessionTitle(currentTitle)) {
			const firstMessage = input.firstMessageOf?.(row) ?? "";
			const parentTitle = parent?.title ?? null;
			const suggestedTitle =
				deriveSessionTitle(firstMessage, {
					businessPrefix: input.rules?.businessPrefix,
					parentTitle,
				}) ??
				(row.repositoryPaths[0]
					? deriveSessionTitle(
							`Обновить ${repoBasename(row.repositoryPaths[0])}`,
							{
								parentTitle,
							},
						)
					: null);
			if (suggestedTitle && suggestedTitle !== currentTitle) {
				proposals.push({
					sessionId: row.sessionId,
					action: "rename",
					currentTitle,
					suggestedTitle,
					reason: currentTitle
						? `Replace raw or placeholder title "${currentTitle}"`
						: "Give the session a clear title from its first task",
					confidence: 0.9,
					risk: "safe",
				});
			}
		} else if (currentTitle) {
			const shortened = shortenSessionTitle(currentTitle, maxTitleLength);
			if (shortened) {
				proposals.push({
					sessionId: row.sessionId,
					action: "rename",
					currentTitle,
					suggestedTitle: shortened,
					reason: `Shorten title to ${maxTitleLength} characters`,
					confidence: 0.92,
					risk: "safe",
				});
			}
		}
	}
	return proposals;
}
