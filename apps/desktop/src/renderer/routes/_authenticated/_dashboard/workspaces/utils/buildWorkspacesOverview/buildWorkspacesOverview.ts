import { resolveProjectIconUrl } from "renderer/hooks/host-projects/resolveProjectIconUrl";
import type { HostProjectItem } from "renderer/hooks/host-projects/useHostProjects";
import {
	isStandaloneSessionDuplicate,
	organizedSessionTitlesFromSessions,
	organizedWorkspaceIdsFromSessions,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarData/filterStandaloneSessionRows";
import type {
	ProjectSession,
	SessionProject,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { isTechnicalStubSession } from "renderer/routes/_authenticated/_dashboard/utils/isTechnicalStubSession";
import type { SessionTreeNode } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceActivityMenu/components/SessionHistoryMenu/sessionTree";
import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";
import type { BoardColumnKey } from "../deriveBoardColumn";

export const OVERVIEW_RECENT_SESSIONS_LIMIT = 5;

export interface OverviewProject {
	key: string;
	kind: "folder" | "host";
	sessionProject: SessionProject | null;
	hostProjectId: string | null;
	name: string;
	iconUrl: string | null;
	icon: string | null;
	color: string | null;
	lead: ProjectSession | null;
	leadSessionId: string | null;
	recentSessions: ProjectSession[];
	recentSessionNodes: SessionTreeNode<ProjectSession>[];
	totalSessions: number;
	activeSessions: number;
	workspaces: AccessibleV2Workspace[];
	lastActivityAt: number;
}

export interface WorkspacesOverview {
	projects: OverviewProject[];
	standaloneWorkspaces: AccessibleV2Workspace[];
}

export function sessionStatusBucket(
	session: Pick<ProjectSession, "status" | "live" | "closedByUser">,
): BoardColumnKey {
	if (
		session.status === "awaiting_input" ||
		(session.status === "dead" && !session.closedByUser)
	) {
		return "attention";
	}
	if (session.status === "running" || session.status === "starting") {
		return "working";
	}
	return "idle";
}

export function isRootProjectSession(session: ProjectSession): boolean {
	return (
		!session.parentSessionId &&
		session.relationType !== "archive" &&
		(session.sessionKind ?? "dialog") === "dialog"
	);
}

export function isLeadSessionTitle(title: string | null | undefined): boolean {
	if (!title) return false;
	const normalized = title.trim().toLowerCase();
	return (
		normalized.startsWith("руководитель") ||
		normalized.startsWith("tech lead") ||
		normalized.startsWith("project lead")
	);
}

function normalizePath(path: string): string {
	return path.replace(/\/+$/, "");
}

function matchesQuery(
	query: string,
	...values: Array<string | null | undefined>
): boolean {
	if (!query) return true;
	return values.some((value) => value?.toLowerCase().includes(query));
}

export function buildWorkspacesOverview(input: {
	sessionProjects: readonly SessionProject[];
	projectSessions: ReadonlyMap<string, readonly ProjectSession[]>;
	hostProjects: readonly HostProjectItem[];
	workspaces: readonly AccessibleV2Workspace[];
	chatWorkspaceIds?: ReadonlySet<string>;
	searchQuery?: string;
	statusFilters?: readonly BoardColumnKey[];
	selectedProjectIds?: readonly string[];
	recentLimit?: number;
}): WorkspacesOverview {
	const query = input.searchQuery?.trim().toLowerCase() ?? "";
	const statusFilters = input.statusFilters ?? [];
	const selectedProjectIds = input.selectedProjectIds ?? [];
	const recentLimit = input.recentLimit ?? OVERVIEW_RECENT_SESSIONS_LIMIT;
	const allFolderSessions = [...input.projectSessions.values()];
	const organizedWorkspaceIds = organizedWorkspaceIdsFromSessions(
		allFolderSessions.map((list) => [...list]),
	);
	const organizedTitles = organizedSessionTitlesFromSessions(
		allFolderSessions.map((list) => [...list]),
	);

	const projects: OverviewProject[] = [];
	const claimedHostKeys = new Set<string>();

	for (const folder of input.sessionProjects) {
		const sessions = input.projectSessions.get(folder.id) ?? [];
		const lead =
			(folder.leadSessionId
				? sessions.find((row) => row.sessionId === folder.leadSessionId)
				: undefined) ??
			sessions.find((row) => row.sessionKind === "project_lead") ??
			sessions.find(
				(row) => isRootProjectSession(row) && isLeadSessionTitle(row.title),
			) ??
			null;
		const roots = sessions.filter(
			(row) =>
				isRootProjectSession(row) &&
				row.sessionId !== lead?.sessionId &&
				!isTechnicalStubSession(row),
		);
		const folderPaths = new Set(
			[folder.path, ...folder.repositoryPaths].map(normalizePath),
		);
		const hostProject = input.hostProjects.find(
			(candidate) =>
				!claimedHostKeys.has(candidate.projectKey) &&
				((candidate.repoPath != null &&
					folderPaths.has(normalizePath(candidate.repoPath))) ||
					candidate.name.toLowerCase() === folder.name.toLowerCase()),
		);
		if (hostProject) claimedHostKeys.add(hostProject.projectKey);

		const projectNameMatches = matchesQuery(
			query,
			folder.name,
			hostProject?.name,
		);
		const visibleRoots = roots.filter(
			(row) =>
				(projectNameMatches || matchesQuery(query, row.title, row.sessionId)) &&
				(statusFilters.length === 0 ||
					statusFilters.includes(sessionStatusBucket(row))),
		);
		const recentSessions = [...visibleRoots]
			.sort((a, b) => b.updatedAt - a.updatedAt)
			.slice(0, recentLimit);
		const childrenByParent = new Map<string, ProjectSession[]>();
		for (const row of sessions) {
			if (
				row.parentSessionId &&
				row.sessionKind !== "agent_run" &&
				row.relationType !== "archive"
			) {
				const list = childrenByParent.get(row.parentSessionId) ?? [];
				list.push(row);
				childrenByParent.set(row.parentSessionId, list);
			}
		}
		const toNode = (row: ProjectSession): SessionTreeNode<ProjectSession> => ({
			...row,
			children: (childrenByParent.get(row.sessionId) ?? [])
				.sort(
					(a, b) =>
						a.updatedAt - b.updatedAt || a.sessionId.localeCompare(b.sessionId),
				)
				.map(toNode),
		});
		const recentSessionNodes = recentSessions.map(toNode);
		const scopedWorkspaces = input.workspaces.filter(
			(workspace) =>
				workspace.projectId === folder.id ||
				(hostProject != null &&
					workspace.projectId === hostProject.projectKey) ||
				(workspace.projectId === null &&
					sessions.some((row) => row.scopeId === workspace.id)),
		);
		const matchesProjectFilter =
			selectedProjectIds.length === 0 ||
			selectedProjectIds.includes(folder.id) ||
			(hostProject != null &&
				selectedProjectIds.includes(hostProject.projectKey));
		if (
			!matchesProjectFilter ||
			((query || statusFilters.length > 0) &&
				recentSessions.length === 0 &&
				scopedWorkspaces.length === 0 &&
				!matchesQuery(query, folder.name, hostProject?.name, lead?.title))
		) {
			continue;
		}

		const lastActivityAt = Math.max(
			folder.updatedAt,
			...roots.map((row) => row.updatedAt),
			...scopedWorkspaces.map((row) => row.lastAgentEventAt ?? 0),
		);
		projects.push({
			key: folder.id,
			kind: "folder",
			sessionProject: folder,
			hostProjectId: hostProject?.projectKey ?? null,
			name: folder.name,
			iconUrl:
				folder.iconUrl ??
				(hostProject ? resolveProjectIconUrl(hostProject) : null),
			icon: folder.icon ?? null,
			color: folder.color ?? hostProject?.color ?? null,
			lead,
			leadSessionId: folder.leadSessionId,
			recentSessions,
			recentSessionNodes,
			totalSessions: roots.length,
			activeSessions: roots.filter(
				(row) => row.live !== false && row.status !== "dead",
			).length,
			workspaces: scopedWorkspaces,
			lastActivityAt,
		});
	}

	for (const hostProject of input.hostProjects) {
		if (claimedHostKeys.has(hostProject.projectKey)) continue;
		if (
			selectedProjectIds.length > 0 &&
			!selectedProjectIds.includes(hostProject.projectKey)
		) {
			continue;
		}
		const scopedWorkspaces = input.workspaces.filter(
			(workspace) => workspace.projectId === hostProject.projectKey,
		);
		if (scopedWorkspaces.length === 0) continue;
		const lastActivityAt = Math.max(
			0,
			...scopedWorkspaces.map(
				(row) => row.lastAgentEventAt ?? row.createdAt.getTime(),
			),
		);
		projects.push({
			key: `host:${hostProject.projectKey}`,
			kind: "host",
			sessionProject: null,
			hostProjectId: hostProject.projectKey,
			name: hostProject.name,
			iconUrl: resolveProjectIconUrl(hostProject),
			icon: null,
			color: hostProject.color,
			lead: null,
			leadSessionId: null,
			recentSessions: [],
			recentSessionNodes: [],
			totalSessions: 0,
			activeSessions: 0,
			workspaces: scopedWorkspaces,
			lastActivityAt,
		});
	}

	const seenStandalone = new Set<string>();
	const standaloneWorkspaces = input.workspaces
		.filter((workspace) => {
			if (
				workspace.projectId !== null ||
				organizedWorkspaceIds.has(workspace.id) ||
				seenStandalone.has(workspace.id) ||
				isStandaloneSessionDuplicate(workspace, {
					organizedTitles,
					chatWorkspaceIds: input.chatWorkspaceIds,
				})
			) {
				return false;
			}
			seenStandalone.add(workspace.id);
			return true;
		})
		.sort(
			(a, b) =>
				(b.lastAgentEventAt ?? b.createdAt.getTime()) -
				(a.lastAgentEventAt ?? a.createdAt.getTime()),
		);

	projects.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
	return { projects, standaloneWorkspaces };
}
