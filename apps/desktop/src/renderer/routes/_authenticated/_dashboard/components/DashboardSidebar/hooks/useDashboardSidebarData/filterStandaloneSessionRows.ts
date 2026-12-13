interface FolderSessionLike {
	scopeId: string;
	projectId: string | null;
	parentSessionId: string | null;
	sessionKind?: string;
	relationType?: string;
	title?: string | null;
}

export interface StandaloneSessionDedup {
	organizedTitles: ReadonlySet<string>;
	chatWorkspaceIds?: ReadonlySet<string>;
	isLocalHost?: boolean;
}

export function normalizeSessionTitle(
	title: string | null | undefined,
): string | null {
	const normalized = title?.trim().toLowerCase();
	return normalized ? normalized : null;
}

export function organizedSessionTitlesFromSessions(
	sessionLists: readonly (readonly FolderSessionLike[])[],
): Set<string> {
	const titles = new Set<string>();
	for (const sessions of sessionLists) {
		for (const session of sessions) {
			if (session.projectId === null) continue;
			const title = normalizeSessionTitle(session.title);
			if (title) titles.add(title);
		}
	}
	return titles;
}

export function activeChatWorkspaceIdsFromSessions(
	unassignedSessions: readonly FolderSessionLike[],
): Set<string> {
	const ids = new Set<string>();
	for (const session of unassignedSessions) {
		if (session.relationType !== "archive") ids.add(session.scopeId);
	}
	return ids;
}

export function isStandaloneSessionDuplicate(
	workspace: {
		id: string;
		name: string;
		projectId: string | null;
		type?: string;
		hostType?: string;
	},
	dedup: StandaloneSessionDedup,
): boolean {
	if (workspace.projectId !== null || workspace.type !== "session") {
		return false;
	}
	const title = normalizeSessionTitle(workspace.name);
	if (title && dedup.organizedTitles.has(title)) return true;
	const isLocal =
		dedup.isLocalHost ??
		(workspace.hostType !== "remote-device" && workspace.hostType !== "cloud");
	if (dedup.chatWorkspaceIds && isLocal) {
		return !dedup.chatWorkspaceIds.has(workspace.id);
	}
	return false;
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
	Row extends {
		id: string;
		name?: string;
		projectId: string | null;
		type?: string;
		hostType?: string;
	},
>(
	rows: readonly Row[],
	organizedWorkspaceIds: ReadonlySet<string>,
	dedup?: StandaloneSessionDedup,
): Row[] {
	return rows.filter((row) => {
		if (row.projectId !== null) return true;
		if (organizedWorkspaceIds.has(row.id)) return false;
		if (dedup && row.name !== undefined) {
			return !isStandaloneSessionDuplicate({ ...row, name: row.name }, dedup);
		}
		return true;
	});
}
