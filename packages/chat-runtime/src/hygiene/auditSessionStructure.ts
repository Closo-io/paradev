import type { ChatSessionRow } from "../db";
import {
	canonicalizeSessionFamilies,
	isBoilerplateSessionTitle,
} from "../projection/sessionCanonicalization";

export const DEFAULT_MAX_SESSION_TITLE_LENGTH = 45;
export const DEFAULT_SHORTEN_TITLE_THRESHOLD = 60;
export const DEFAULT_MAX_SESSION_DEPTH = 3;

export type SessionAuditRisk = "safe" | "needs_approval";

export type SessionAuditReasonCode =
	| "archive_empty_stub"
	| "reparent_orphan"
	| "lift_depth"
	| "reparent_map_repo"
	| "reparent_map_keyword"
	| "rename_placeholder"
	| "rename_untitled"
	| "shorten_title";

export type SessionAuditReasonParams = {
	targetTitle?: string;
	maxTitleLength?: number;
	maxDepth?: number;
	mapLabel?: string;
};

export type SessionAuditProposal = {
	sessionId: string;
	action: "rename" | "reparent" | "archive";
	currentTitle: string | null;
	suggestedTitle?: string;
	currentParentId?: string | null;
	suggestedParentId?: string | null;
	reason: string;
	reasonCode: SessionAuditReasonCode;
	reasonParams?: SessionAuditReasonParams;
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

const MAP_KEYWORD_STOP_WORDS = new Set([
	"которые",
	"которая",
	"который",
	"которое",
	"сервисах",
	"сервисы",
	"другие",
	"других",
	"этот",
	"эта",
	"это",
	"раздел",
	"всех",
	"всего",
	"только",
	"работа",
	"работы",
	"материалы",
	"документы",
	"роадмап",
	"which",
	"that",
	"with",
	"from",
	"this",
	"other",
	"others",
	"services",
	"service",
	"tasks",
	"materials",
	"roadmap",
]);

const NON_REPO_TOKENS = new Set([
	"i18n",
	"l10n",
	"locales",
	"repos",
	"repo",
	"this",
	"section",
]);

const FILE_EXTENSION_PATTERN =
	/\.(?:md|markdown|json|ya?ml|toml|ts|tsx|js|jsx|mjs|cjs|py|sql|txt|csv|xml|html|css|sh|env|lock)$/i;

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

function extractKeywords(text: string): string[] {
	return [
		...new Set(
			text
				.toLowerCase()
				.split(/[^\p{L}\p{N}_-]+/u)
				.map((word) => word.trim())
				.filter(
					(word) => word.length >= 4 && !MAP_KEYWORD_STOP_WORDS.has(word),
				),
		),
	];
}

function extractRepositories(text: string): string[] {
	const backticked = [...text.matchAll(/`([^`]+)`/g)].map(
		(match) => match[1] ?? "",
	);
	const candidates = [
		...backticked,
		...text.replace(/`[^`]+`/g, " ").split(/[\s,;()]+/),
	];
	const repos: string[] = [];
	for (const raw of candidates) {
		let token = raw.trim().replace(/^["'*]+|["'*]+$/g, "");
		if (!token || FILE_EXTENSION_PATTERN.test(token)) continue;
		if (token.includes("/")) token = token.split("/")[0] ?? token;
		const normalized = token.toLowerCase();
		if (
			!/^[a-z0-9][a-z0-9._-]*$/.test(normalized) ||
			!/[a-z]/.test(normalized) ||
			NON_REPO_TOKENS.has(normalized)
		) {
			continue;
		}
		repos.push(normalized);
	}
	return [...new Set(repos)];
}

function parseTableRow(rawLine: string): string[] | null {
	const trimmed = rawLine.trim();
	if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null;
	if (/^\|[\s\-:|]+\|$/.test(trimmed)) return null;
	return trimmed
		.slice(1, -1)
		.split("|")
		.map((cell) => cell.trim());
}

export function parseProjectMap(markdown: string): ProjectMapEntry[] {
	const entries: ProjectMapEntry[] = [];
	const seenLabels = new Set<string>();
	const pushEntry = (entry: ProjectMapEntry) => {
		const key = entry.label.trim().toLowerCase();
		if (!key || seenLabels.has(key)) return;
		seenLabels.add(key);
		entries.push(entry);
	};

	for (const rawLine of markdown.split(/\r?\n/)) {
		const cells = parseTableRow(rawLine);
		if (cells) {
			const [rawLabel = "", scope = "", code = ""] = cells;
			if (/^(сессия|session|название|name)$/i.test(rawLabel)) continue;
			const label = rawLabel.replace(/\*\*/g, "").replace(/`/g, "").trim();
			if (!label || label.length > 80 || cells.length < 2) continue;
			pushEntry({
				label,
				keywords: extractKeywords(scope),
				repositories: extractRepositories(code),
			});
			continue;
		}

		const bullet = rawLine.trim().match(/^[-*]\s+(.+)$/);
		if (!bullet) continue;
		const content = (bullet[1] ?? "")
			.replace(/\*\*/g, "")
			.replace(/`/g, "")
			.trim();
		const colon = content.indexOf(":");
		if (colon <= 0) continue;
		const label = content.slice(0, colon).trim();
		if (!label || label.length > 80) continue;
		const rest = content.slice(colon + 1);
		const repoMatch = rest.match(/repos?(?:itories)?\s*:\s*([^;)]+)/i);
		const repositories = repoMatch
			? extractRepositories(repoMatch[1] ?? "")
			: [];
		const scope = rest.replace(/repos?(?:itories)?\s*:[^;)]+/gi, " ");
		pushEntry({
			label,
			keywords: extractKeywords(scope),
			repositories,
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

export function isMapRootTitle(
	title: string | null | undefined,
	entries: readonly ProjectMapEntry[],
): boolean {
	const normalized = title?.trim().toLowerCase();
	if (!normalized) return false;
	return entries.some((entry) => {
		const label = entry.label.trim().toLowerCase();
		return (
			label === normalized ||
			(!label.includes(":") && normalized.startsWith(`${label}:`))
		);
	});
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
	shortenThreshold?: number;
	maxDepth?: number;
	firstMessageOf?: (row: ChatSessionRow) => string | null;
	hasUserMessages?: (row: ChatSessionRow) => boolean;
}): SessionAuditProposal[] {
	const { sessions, leadSessionId } = input;
	const maxTitleLength =
		input.maxTitleLength ?? DEFAULT_MAX_SESSION_TITLE_LENGTH;
	const shortenThreshold = Math.max(
		input.shortenThreshold ?? DEFAULT_SHORTEN_TITLE_THRESHOLD,
		maxTitleLength,
	);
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
		const fullTitle = root.title?.trim().toLowerCase();
		if (!fullTitle) continue;
		if (!rootByLabel.has(fullTitle)) rootByLabel.set(fullTitle, root);
		for (const entry of mapEntries) {
			const label = entry.label.trim().toLowerCase();
			if (
				!label.includes(":") &&
				fullTitle.startsWith(`${label}:`) &&
				!rootByLabel.has(label)
			) {
				rootByLabel.set(label, root);
			}
		}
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
		if (
			row.sessionKind === "project_lead" ||
			row.sessionKind === "company_lead" ||
			row.sessionId === leadSessionId
		)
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
				reasonCode: "archive_empty_stub",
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
				? rootByLabel.get(match.entry.label.trim().toLowerCase())
				: undefined;
			const isMapTarget = isMapRootTitle(currentTitle, mapEntries);
			const useTarget = targetRoot && !isMapTarget;
			proposals.push({
				sessionId: row.sessionId,
				action: "reparent",
				currentTitle,
				currentParentId: row.parentSessionId,
				suggestedParentId: useTarget ? targetRoot.sessionId : null,
				reason: useTarget
					? `Parent session is archived or missing; move under "${targetRoot.title}"`
					: "Parent session is archived or missing; promote to root",
				reasonCode: "reparent_orphan",
				...(useTarget
					? {
							reasonParams: {
								targetTitle: targetRoot.title ?? "",
							},
						}
					: {}),
				confidence: useTarget ? 0.9 : 0.8,
				risk:
					match?.risk === "needs_approval" && useTarget
						? "needs_approval"
						: "safe",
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
					reasonCode: "lift_depth",
					reasonParams: {
						maxDepth,
						targetTitle: current.title ?? current.sessionId,
					},
					confidence: 0.95,
					risk: "safe",
				});
				continue;
			}
		}

		if (!row.parentSessionId && !isMapRootTitle(currentTitle, mapEntries)) {
			const match = matchMapEntry(row, mapEntries);
			const targetRoot = match
				? rootByLabel.get(match.entry.label.trim().toLowerCase())
				: undefined;
			if (match && targetRoot && targetRoot.sessionId !== row.sessionId) {
				proposals.push({
					sessionId: row.sessionId,
					action: "reparent",
					currentTitle,
					currentParentId: null,
					suggestedParentId: targetRoot.sessionId,
					reason: `Matches top-level project "${match.entry.label}" by ${match.risk === "safe" ? "repository" : "keywords"}`,
					reasonCode:
						match.risk === "safe"
							? "reparent_map_repo"
							: "reparent_map_keyword",
					reasonParams: { mapLabel: match.entry.label },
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
							{ parentTitle },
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
					reasonCode: currentTitle ? "rename_placeholder" : "rename_untitled",
					confidence: 0.9,
					risk: "safe",
				});
			}
		} else if (
			currentTitle &&
			currentTitle.length > shortenThreshold &&
			!row.customTitle?.trim()
		) {
			const shortened = shortenSessionTitle(currentTitle, maxTitleLength);
			if (shortened) {
				proposals.push({
					sessionId: row.sessionId,
					action: "rename",
					currentTitle,
					suggestedTitle: shortened,
					reason: `Shorten title longer than ${shortenThreshold} characters to ${maxTitleLength}`,
					reasonCode: "shorten_title",
					reasonParams: { maxTitleLength },
					confidence: 0.8,
					risk: "needs_approval",
				});
			}
		}
	}
	return proposals;
}
