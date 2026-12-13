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
	localSummary?: OrgActivityBadge | null,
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
		running: Math.max(
			summary?.running ?? 0,
			local.running,
			localSummary?.running ?? 0,
		),
		needsInput: Math.max(
			summary?.needsInput ?? 0,
			local.needsInput,
			localSummary?.needsInput ?? 0,
		),
		attention: Boolean(
			summary?.attention || local.attention || localSummary?.attention,
		),
		firstAttentionSessionId:
			localSummary?.firstAttentionSessionId ??
			local.firstAttentionSessionId ??
			summary?.firstAttentionSessionId ??
			null,
	};
}
