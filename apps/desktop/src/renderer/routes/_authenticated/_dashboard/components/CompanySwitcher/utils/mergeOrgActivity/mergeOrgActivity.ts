import {
	computeOrgActivityBadge,
	type OrgActivityBadge,
} from "@superset/shared/company-workspaces";

export interface LiveWorkspaceRow {
	id: string;
	organizationId?: string | null;
	agentStatus?: string | null;
	sessionKind?: string | null;
	hasUnread?: boolean;
}

export function mergeOrgActivity(
	summary: OrgActivityBadge | undefined,
	liveRows: readonly LiveWorkspaceRow[],
): OrgActivityBadge {
	const local = computeOrgActivityBadge(
		liveRows.map((row) => ({
			sessionId: row.id,
			status:
				row.agentStatus === "working"
					? "running"
					: row.agentStatus === "permission"
						? "needs_input"
						: "idle",
			sessionKind: row.sessionKind,
			hasUnread: row.hasUnread ?? row.agentStatus === "failed",
		})),
	);
	return {
		running: Math.max(summary?.running ?? 0, local.running),
		needsInput: Math.max(summary?.needsInput ?? 0, local.needsInput),
		attention: Boolean(summary?.attention || local.attention),
		firstAttentionSessionId:
			local.firstAttentionSessionId ?? summary?.firstAttentionSessionId ?? null,
	};
}
