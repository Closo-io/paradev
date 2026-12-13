import type { ChatSessionRow } from "../db";

export type SessionCanonicalRow = Pick<
	ChatSessionRow,
	| "sessionId"
	| "parentSessionId"
	| "harnessSessionId"
	| "sourceSessionId"
	| "sourceAgentId"
	| "sessionKind"
	| "relationType"
	| "customTitle"
	| "title"
	| "closedByUser"
	| "updatedAt"
>;

const BOILERPLATE_TITLE_PATTERNS = [
	/^continue the work from\b/i,
	/^background \(from the session\b/i,
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
];

export function isBoilerplateSessionTitle(
	title: string | null | undefined,
): boolean {
	const trimmed = title?.trim();
	return Boolean(
		trimmed &&
			BOILERPLATE_TITLE_PATTERNS.some((pattern) => pattern.test(trimmed)),
	);
}

export function meaningfulSessionTitle(
	row: Pick<SessionCanonicalRow, "customTitle" | "title">,
): string | null {
	const custom = row.customTitle?.trim();
	if (custom && !isBoilerplateSessionTitle(custom)) return custom;
	const title = row.title?.trim();
	if (title && !isBoilerplateSessionTitle(title)) return title;
	return null;
}

function relationRank(row: SessionCanonicalRow): number {
	if (row.relationType === "continuation") return 0;
	if (row.relationType === "archive") return 1;
	return 2;
}

/** Positive when `a` is a better canonical representative than `b`. */
export function compareSessionCanonicalPriority(
	a: SessionCanonicalRow,
	b: SessionCanonicalRow,
): number {
	const openA = a.closedByUser ? 0 : 1;
	const openB = b.closedByUser ? 0 : 1;
	if (openA !== openB) return openA - openB;
	const namedA = meaningfulSessionTitle(a) ? 1 : 0;
	const namedB = meaningfulSessionTitle(b) ? 1 : 0;
	if (namedA !== namedB) return namedA - namedB;
	if (relationRank(a) !== relationRank(b))
		return relationRank(a) - relationRank(b);
	if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt;
	return b.sessionId.localeCompare(a.sessionId);
}

function pickCanonical<T extends SessionCanonicalRow>(
	members: readonly T[],
	leadSessionId?: string | null,
): T | undefined {
	if (leadSessionId) {
		const lead = members.find((row) => row.sessionId === leadSessionId);
		if (lead) return lead;
	}
	const active = members.filter((row) => row.relationType !== "archive");
	const archived = members.filter((row) => row.relationType === "archive");
	const bestActive = [...active].sort((a, b) =>
		compareSessionCanonicalPriority(b, a),
	)[0];
	const bestArchived = [...archived].sort((a, b) => {
		const named =
			Number(Boolean(meaningfulSessionTitle(b))) -
			Number(Boolean(meaningfulSessionTitle(a)));
		if (named !== 0) return named;
		if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
		return a.sessionId.localeCompare(b.sessionId);
	})[0];
	if (
		bestArchived &&
		(!bestActive || bestArchived.updatedAt >= bestActive.updatedAt)
	) {
		return bestArchived;
	}
	return bestActive ?? bestArchived ?? members[0];
}

export type CanonicalizedSessionFamilies<Row extends SessionCanonicalRow> = {
	rows: Row[];
	canonicalById: ReadonlyMap<string, string>;
	membersByCanonicalId: ReadonlyMap<string, readonly Row[]>;
};

/**
 * Collapses epochs and continuations of the same chat into one row per family,
 * keeping children attached to the canonical row and promoting their titles.
 */
export function canonicalizeSessionFamilies<Row extends SessionCanonicalRow>(
	rows: readonly Row[],
	options: {
		leadSessionId?: string | null;
		allRows?: readonly Row[];
	} = {},
): CanonicalizedSessionFamilies<Row> {
	const parent = new Map<string, string>();
	const find = (id: string): string => {
		let root = id;
		while (parent.get(root) !== root) {
			const next = parent.get(root);
			if (next === undefined) break;
			root = next;
		}
		let current = id;
		while (current !== root) {
			const next = parent.get(current);
			if (next === undefined) break;
			parent.set(current, root);
			current = next;
		}
		return root;
	};
	const union = (a: string, b: string) => {
		const ra = find(a);
		const rb = find(b);
		if (ra !== rb) parent.set(ra, rb);
	};

	for (const row of rows) parent.set(row.sessionId, row.sessionId);
	const byNative = new Map<string, string>();
	const byImportSource = new Map<string, string>();
	const byId = new Map(rows.map((row) => [row.sessionId, row]));
	for (const row of rows) {
		if (row.sessionKind === "agent_run") continue;
		if (row.harnessSessionId) {
			const seen = byNative.get(row.harnessSessionId);
			if (seen) union(row.sessionId, seen);
			else byNative.set(row.harnessSessionId, row.sessionId);
		}
		if (row.sourceSessionId && row.sourceAgentId) {
			const key = `${row.sourceSessionId}:${row.sourceAgentId}`;
			const seen = byImportSource.get(key);
			if (seen) union(row.sessionId, seen);
			else byImportSource.set(key, row.sessionId);
		}
		if (
			row.relationType === "continuation" &&
			row.parentSessionId &&
			byId.get(row.parentSessionId)?.sessionKind !== "agent_run"
		) {
			const parentRow = byId.get(row.parentSessionId);
			if (
				parentRow &&
				(!row.harnessSessionId || !parentRow.harnessSessionId) &&
				row.harnessSessionId === parentRow.harnessSessionId
			) {
				union(row.sessionId, row.parentSessionId);
			}
		}
	}

	const groups = new Map<string, Row[]>();
	for (const row of rows) {
		const root = find(row.sessionId);
		const list = groups.get(root) ?? [];
		list.push(row);
		groups.set(root, list);
	}

	const canonicalById = new Map<string, string>();
	const membersByCanonicalId = new Map<string, Row[]>();
	const canonicalRows: Row[] = [];
	for (const members of groups.values()) {
		const chosen = pickCanonical(members, options.leadSessionId);
		if (!chosen) continue;
		const familyTitle = members
			.map(meaningfulSessionTitle)
			.find((title): title is string => Boolean(title));
		const resolved =
			!meaningfulSessionTitle(chosen) && familyTitle
				? { ...chosen, title: familyTitle }
				: chosen;
		for (const member of members)
			canonicalById.set(member.sessionId, resolved.sessionId);
		membersByCanonicalId.set(resolved.sessionId, members);
		canonicalRows.push(resolved);
	}

	const allById = new Map<string, Row>();
	for (const row of options.allRows ?? rows) allById.set(row.sessionId, row);
	for (const row of rows) allById.set(row.sessionId, row);
	const rootOf = (id: string): string => canonicalById.get(id) ?? id;

	const remapParent = (row: Row): Row => {
		const ownId = row.sessionId;
		const visited = new Set<string>([ownId]);
		let current: Row | undefined = row;
		let externalId: string | null = null;
		while (current?.parentSessionId) {
			const candidateId = current.parentSessionId;
			if (visited.has(candidateId)) break;
			visited.add(candidateId);
			const mapped = rootOf(candidateId);
			if (mapped === ownId) {
				current = allById.get(candidateId);
				continue;
			}
			if (canonicalById.has(mapped)) externalId = mapped;
			break;
		}
		if (externalId === row.parentSessionId) return row;
		const relationType =
			row.relationType === "continuation"
				? externalId
					? "subagent"
					: "root"
				: row.relationType;
		return {
			...row,
			parentSessionId: externalId,
			relationType: relationType as Row["relationType"],
		};
	};

	return {
		rows: canonicalRows.map(remapParent),
		canonicalById,
		membersByCanonicalId,
	};
}
