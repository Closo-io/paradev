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
	options?: { excludeSessionId?: string | null },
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
	const excludeId = options?.excludeSessionId ?? null;
	const excludedCompleted =
		excludeId !== null &&
		(localSummary?.firstCompletedSessionId === excludeId ||
			summary?.firstCompletedSessionId === excludeId);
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
		completed: Math.max(
			0,
			Math.max(
				summary?.completed ?? 0,
				local.completed ?? 0,
				localSummary?.completed ?? 0,
			) - (excludedCompleted ? 1 : 0),
		),
		firstCompletedSessionId:
			(localSummary?.firstCompletedSessionId &&
			localSummary.firstCompletedSessionId !== excludeId
				? localSummary.firstCompletedSessionId
				: null) ??
			(summary?.firstCompletedSessionId &&
			summary.firstCompletedSessionId !== excludeId
				? summary.firstCompletedSessionId
				: null) ??
			null,
	};
}
