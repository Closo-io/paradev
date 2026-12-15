import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { useMemo } from "react";
import { useCompanyDirectorOverview } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useCompanyDirector";
import {
	type AccessibleV2Workspace,
	useAccessibleWorkspaces,
} from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import {
	bucketWorkspaces,
	type SwitcherGroup,
} from "../../utils/bucketWorkspaces";
import {
	parseSwitcherQuery,
	type SwitcherQuery,
} from "../../utils/parseSwitcherQuery";
import {
	forWorkspaceSearch,
	scopeWorkspaces,
} from "../../utils/scopeWorkspaces";

export interface SwitcherGroups {
	groups: SwitcherGroup<AccessibleV2Workspace>[];
	query: SwitcherQuery;
}

export function useSwitcherGroups(
	rawQuery: string,
	enabled = true,
): SwitcherGroups {
	const { all: workspaces } = useAccessibleWorkspaces({
		liveState: !enabled
			? undefined
			: rawQuery.trimStart().startsWith("#")
				? "status"
				: "cached",
	});
	const { t } = useLingui();
	const label = t({ message: "Coordinator" });
	const { overview } = useCompanyDirectorOverview();
	const coordinatorId = overview?.director.workspaceId;
	const currentPath = useLocation({ select: (loc) => loc.pathname });
	const currentId = currentPath.match(/^\/workspace\/([^/]+)/)?.[1] ?? null;
	const query = useMemo(
		() =>
			parseSwitcherQuery(
				rawQuery,
				workspaces.map((workspace) => workspace.createdByName),
			),
		[rawQuery, workspaces],
	);
	const groups = useMemo(
		() =>
			bucketWorkspaces(
				forWorkspaceSearch(
					scopeWorkspaces(workspaces, query, currentId),
					query.scope,
					coordinatorId,
					label,
				),
				currentId,
			),
		[workspaces, query, currentId, coordinatorId, label],
	);
	return { groups, query };
}
