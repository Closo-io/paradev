const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTechnicalStubSession(session: {
	sessionKind?: string;
	parentSessionId: string | null;
	title: string | null;
	customTitle?: string | null;
	hasUserMessages?: boolean;
}): boolean {
	if (session.hasUserMessages !== false) return false;
	if (session.customTitle) return false;
	if (
		(session.sessionKind ?? "dialog") !== "dialog" ||
		session.parentSessionId !== null
	) {
		return false;
	}
	const title = session.title?.trim();
	return !title || UUID_PATTERN.test(title);
}

export function partitionTechnicalStubSessions<
	T extends {
		sessionKind?: string;
		parentSessionId: string | null;
		title: string | null;
		customTitle?: string | null;
		hasUserMessages?: boolean;
	},
>(sessions: readonly T[]): { visible: T[]; technical: T[] } {
	const visible: T[] = [];
	const technical: T[] = [];
	for (const session of sessions) {
		(isTechnicalStubSession(session) ? technical : visible).push(session);
	}
	return { visible, technical };
}
