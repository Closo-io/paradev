export interface OrgActivitySessionInput {
	sessionId: string;
	status: string;
	sessionKind?: string | null;
	hasUnread?: boolean;
	unreadCompleted?: boolean;
}

export interface OrgActivityBadge {
	running: number;
	needsInput: number;
	attention: boolean;
	firstAttentionSessionId: string | null;
	completed?: number;
	firstCompletedSessionId?: string | null;
}

const RUNNING_STATUSES = new Set(["running", "starting", "in_progress"]);
const WAITING_STATUSES = new Set([
	"waiting",
	"needs_input",
	"awaiting_input",
	"permission",
	"paused",
]);

export function computeOrgActivityBadge(
	sessions: readonly OrgActivitySessionInput[],
): OrgActivityBadge {
	let running = 0;
	let needsInput = 0;
	let completed = 0;
	let firstAttentionSessionId: string | null = null;
	let firstCompletedSessionId: string | null = null;

	for (const session of sessions) {
		const status = session.status.toLowerCase();
		if (RUNNING_STATUSES.has(status)) running++;
		if (WAITING_STATUSES.has(status)) needsInput++;
		if (session.unreadCompleted === true) {
			completed++;
			firstCompletedSessionId ??= session.sessionId;
		}
		const leadUnread =
			session.sessionKind === "project_lead" && session.hasUnread === true;
		if (
			firstAttentionSessionId === null &&
			(leadUnread || WAITING_STATUSES.has(status))
		) {
			firstAttentionSessionId = session.sessionId;
		}
	}

	return {
		running,
		needsInput,
		attention: firstAttentionSessionId !== null,
		firstAttentionSessionId,
		completed,
		firstCompletedSessionId,
	};
}

export function organizationIdsFromRows<
	Row extends { organizationId: string | null },
>(rows: readonly Row[], activeOrganizationId: string | null): Row[] {
	if (!activeOrganizationId) return [];
	return rows.filter((row) => row.organizationId === activeOrganizationId);
}
