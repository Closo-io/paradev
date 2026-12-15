import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { matchesCreator, type SwitcherQuery } from "../parseSwitcherQuery";

type ScopeInputs = Pick<
	AccessibleV2Workspace,
	"id" | "isInSidebar" | "createdByName"
>;

/** The current workspace stays in scope: it may have been opened from outside the sidebar. */
export function scopeWorkspaces<T extends ScopeInputs>(
	workspaces: T[],
	query: Pick<SwitcherQuery, "scope" | "creator">,
	currentId: string | null,
): T[] {
	return workspaces.filter((workspace) => {
		if (query.creator) {
			return matchesCreator(workspace.createdByName, query.creator);
		}
		if (query.scope === "all") return true;
		return workspace.isInSidebar || workspace.id === currentId;
	});
}

/** Failed launches used to leave empty company-director workspaces behind.
 * Keep them accessible through #, but never guess which one is the coordinator. */
export function forWorkspaceSearch<
	T extends Pick<AccessibleV2Workspace, "id" | "name" | "type">,
>(
	rows: T[],
	scope: SwitcherQuery["scope"],
	coordinatorId: string | null | undefined,
	label: string,
): T[] {
	if (scope === "all") return rows;
	return rows.flatMap((row) => {
		if (row.type !== "session" || row.name !== "company-director") return [row];
		return row.id === coordinatorId ? [{ ...row, name: label }] : [];
	});
}
