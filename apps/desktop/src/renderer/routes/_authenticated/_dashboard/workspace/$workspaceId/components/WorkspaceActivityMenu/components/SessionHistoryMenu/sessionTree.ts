export type SessionTreeRecord = {
	sessionId: string;
	parentSessionId: string | null;
	updatedAt: number;
	harnessSessionId?: string | null;
	sourceSessionId?: string | null;
	sourceAgentId?: string | null;
	relationType?: string | null;
	closedByUser?: boolean | null;
	title?: string | null;
	customTitle?: string | null;
};

export type SessionTreeNode<T extends SessionTreeRecord> = T & {
	children: SessionTreeNode<T>[];
};

const BOILERPLATE_TITLE_PATTERNS = [
	/^continue the work from\b/i,
	/^background \(from the session\b/i,
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
];

function meaningfulTitle(
	row: Pick<SessionTreeRecord, "customTitle" | "title">,
): string | null {
	const custom = row.customTitle?.trim();
	if (custom && !BOILERPLATE_TITLE_PATTERNS.some((p) => p.test(custom)))
		return custom;
	const title = row.title?.trim();
	if (title && !BOILERPLATE_TITLE_PATTERNS.some((p) => p.test(title)))
		return title;
	return null;
}

function relationRank(row: SessionTreeRecord): number {
	if (row.relationType === "continuation") return 0;
	if (row.relationType === "archive") return 1;
	return 2;
}

function compareCanonicalPriority(
	a: SessionTreeRecord,
	b: SessionTreeRecord,
): number {
	const open = Number(!a.closedByUser) - Number(!b.closedByUser);
	if (open !== 0) return open;
	const named =
		Number(Boolean(meaningfulTitle(a))) - Number(Boolean(meaningfulTitle(b)));
	if (named !== 0) return named;
	if (relationRank(a) !== relationRank(b))
		return relationRank(a) - relationRank(b);
	if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt;
	return b.sessionId.localeCompare(a.sessionId);
}

function pickCanonicalGroup<T extends SessionTreeRecord>(
	group: readonly T[],
): T | undefined {
	const active = group.filter((row) => row.relationType !== "archive");
	const archived = group.filter((row) => row.relationType === "archive");
	const bestActive = [...active].sort((a, b) =>
		compareCanonicalPriority(b, a),
	)[0];
	const bestArchived = [...archived].sort((a, b) => {
		const named =
			Number(Boolean(meaningfulTitle(b))) - Number(Boolean(meaningfulTitle(a)));
		if (named !== 0) return named;
		if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
		return a.sessionId.localeCompare(b.sessionId);
	})[0];
	const chosen =
		bestArchived &&
		(!bestActive || bestArchived.updatedAt >= bestActive.updatedAt)
			? bestArchived
			: (bestActive ?? bestArchived ?? group[0]);
	if (!chosen) return undefined;
	if (meaningfulTitle(chosen)) return chosen;
	const familyTitle = group
		.map(meaningfulTitle)
		.find((t): t is string => Boolean(t));
	return familyTitle ? { ...chosen, title: familyTitle } : chosen;
}

function createsCycle(
	sessionId: string,
	parentId: string,
	parentById: ReadonlyMap<string, string | null>,
): boolean {
	const visited = new Set([sessionId]);
	let currentId: string | null = parentId;
	while (currentId) {
		if (visited.has(currentId)) return true;
		visited.add(currentId);
		currentId = parentById.get(currentId) ?? null;
	}
	return false;
}

function sourceKey(session: SessionTreeRecord): string | null {
	if (session.harnessSessionId) return `native:${session.harnessSessionId}`;
	if (session.sourceSessionId && session.sourceAgentId)
		return `source:${session.sourceSessionId}:${session.sourceAgentId}`;
	return null;
}

export function buildSessionTree<T extends SessionTreeRecord>(
	sessions: readonly T[],
): SessionTreeNode<T>[] {
	const groups = new Map<string, T[]>();
	for (const session of sessions) {
		const key = sourceKey(session) ?? `id:${session.sessionId}`;
		const group = groups.get(key) ?? [];
		group.push(session);
		groups.set(key, group);
	}
	const canonicalById = new Map<string, string>();
	const unique: T[] = [];
	for (const group of groups.values()) {
		const chosen = pickCanonicalGroup(group);
		if (!chosen) continue;
		for (const member of group)
			canonicalById.set(member.sessionId, chosen.sessionId);
		unique.push(chosen);
	}
	const rawById = new Map(
		sessions.map((session) => [session.sessionId, session]),
	);
	const byId = new Map(unique.map((session) => [session.sessionId, session]));
	const candidateParentById = new Map<string, string | null>();
	for (const session of unique) {
		const visited = new Set<string>([session.sessionId]);
		let current: T | undefined = session;
		let parentId: string | null = null;
		while (current?.parentSessionId) {
			const candidate = current.parentSessionId;
			if (visited.has(candidate)) break;
			visited.add(candidate);
			const mapped = canonicalById.get(candidate) ?? candidate;
			if (mapped === session.sessionId) {
				current = rawById.get(candidate);
				continue;
			}
			if (byId.has(mapped)) parentId = mapped;
			break;
		}
		candidateParentById.set(session.sessionId, parentId);
	}

	const childrenByParent = new Map<string | null, T[]>();
	unique.forEach((session, index) => {
		const candidate = candidateParentById.get(session.sessionId) ?? null;
		const parentId =
			candidate !== null &&
			!createsCycle(session.sessionId, candidate, candidateParentById)
				? candidate
				: null;
		const resolved =
			parentId === null && session.relationType === "continuation"
				? { ...session, relationType: "root" }
				: session;
		unique[index] = resolved;
		const siblings = childrenByParent.get(parentId) ?? [];
		siblings.push(resolved);
		childrenByParent.set(parentId, siblings);
	});

	const materialize = (parentId: string | null): SessionTreeNode<T>[] =>
		(childrenByParent.get(parentId) ?? [])
			.slice()
			.sort((left, right) => right.updatedAt - left.updatedAt)
			.map((session) => ({
				...session,
				children: materialize(session.sessionId),
			}));

	return materialize(null);
}

export const SESSION_CHILDREN_PAGE_SIZE = 10;

export function paginateSessionChildren<T>(
	children: readonly T[],
	visibleCount: number,
	pageSize = SESSION_CHILDREN_PAGE_SIZE,
): { items: readonly T[]; remaining: number } {
	const limit = Math.max(pageSize, Math.floor(visibleCount));
	const items = children.slice(0, limit);
	return { items, remaining: children.length - items.length };
}
