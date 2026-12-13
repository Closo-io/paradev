interface FolderSessionLike {
	scopeId: string;
	projectId: string | null;
	parentSessionId: string | null;
	sessionKind?: string;
	relationType?: string;
}

export function organizedWorkspaceIdsFromSessions(
	sessionLists: readonly (readonly FolderSessionLike[])[],
): Set<string> {
	const ids = new Set<string>();
	for (const sessions of sessionLists) {
		for (const session of sessions) {
			if (
				(session.projectId !== null && session.relationType !== "archive") ||
				(session.sessionKind === "dialog" && session.parentSessionId !== null)
			) {
				ids.add(session.scopeId);
			}
		}
	}
	return ids;
}

export function filterStandaloneSessionRows<
	Row extends { id: string; projectId: string | null },
>(rows: readonly Row[], organizedWorkspaceIds: ReadonlySet<string>): Row[] {
	if (organizedWorkspaceIds.size === 0) return [...rows];
	return rows.filter(
		(row) => row.projectId !== null || !organizedWorkspaceIds.has(row.id),
	);
}
