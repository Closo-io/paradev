export type SessionTreeRecord = {
	sessionId: string;
	parentSessionId: string | null;
	updatedAt: number;
	harnessSessionId?: string | null;
	sourceSessionId?: string | null;
	sourceAgentId?: string | null;
};

export type SessionTreeNode<T extends SessionTreeRecord> = T & {
	children: SessionTreeNode<T>[];
};

function createsCycle<T extends SessionTreeRecord>(
	session: T,
	parentId: string,
	byId: ReadonlyMap<string, T>,
): boolean {
	const visited = new Set([session.sessionId]);
	let currentId: string | null = parentId;
	while (currentId) {
		if (visited.has(currentId)) return true;
		visited.add(currentId);
		currentId = byId.get(currentId)?.parentSessionId ?? null;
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
	const canonicalBySource = new Map<string, string>();
	const canonicalById = new Map<string, string>();
	const unique: T[] = [];
	for (const session of sessions) {
		const key = sourceKey(session);
		const existingId = key ? canonicalBySource.get(key) : undefined;
		if (existingId) {
			canonicalById.set(session.sessionId, existingId);
			continue;
		}
		if (key) canonicalBySource.set(key, session.sessionId);
		canonicalById.set(session.sessionId, session.sessionId);
		unique.push(session);
	}
	const byId = new Map(unique.map((session) => [session.sessionId, session]));
	const childrenByParent = new Map<string | null, T[]>();

	for (const session of unique) {
		const requestedParent = session.parentSessionId
			? (canonicalById.get(session.parentSessionId) ?? session.parentSessionId)
			: null;
		const parentId =
			requestedParent &&
			requestedParent !== session.sessionId &&
			byId.has(requestedParent) &&
			!createsCycle(session, requestedParent, byId)
				? requestedParent
				: null;
		const siblings = childrenByParent.get(parentId) ?? [];
		siblings.push(session);
		childrenByParent.set(parentId, siblings);
	}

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
