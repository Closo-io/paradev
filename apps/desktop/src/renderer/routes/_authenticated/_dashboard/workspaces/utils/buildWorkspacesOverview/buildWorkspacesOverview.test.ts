import { describe, expect, test } from "bun:test";
import type { HostProjectItem } from "renderer/hooks/host-projects/useHostProjects";
import type {
	ProjectSession,
	SessionProject,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";
import { buildWorkspacesOverview } from "./buildWorkspacesOverview";

const session = (
	sessionId: string,
	overrides: Partial<ProjectSession> = {},
): ProjectSession => ({
	sessionId,
	scopeId: `ws-${sessionId}`,
	harness: "kimi",
	harnessSessionId: null,
	parentSessionId: null,
	relationType: "root",
	sessionKind: "dialog",
	source: "paradev",
	sourceSessionId: null,
	sourceAgentId: null,
	importBatchId: null,
	sourcePath: null,
	contentHash: null,
	projectId: "p-closo",
	repositoryPaths: [],
	agentConfigId: null,
	launchTerminalId: null,
	epoch: "1",
	status: "idle",
	title: sessionId,
	customTitle: null,
	queuedCount: 0,
	updatedAt: 100,
	closedAt: 0,
	closedByUser: false,
	lastReadAt: null,
	live: true,
	...overrides,
});

const closoFolder: SessionProject = {
	id: "p-closo",
	name: "Closo",
	path: "/work/closo",
	repositoryPaths: ["/work/closo"],
	leadSessionId: "lead-closo",
	icon: null,
	iconUrl: null,
	color: null,
	createdAt: 1,
	updatedAt: 1,
};

const workspace = (
	id: string,
	projectId: string | null,
): AccessibleV2Workspace =>
	({
		id,
		projectId,
		name: id,
		branch: "main",
		type: projectId ? "worktree" : "session",
		createdAt: new Date(1000),
		lastAgentEventAt: null,
		archivedAt: null,
	}) as AccessibleV2Workspace;

describe("buildWorkspacesOverview", () => {
	test("picks the project lead, sorts top recent root sessions and hides archived/subagent/lead duplicates", () => {
		const lead = session("lead-closo", {
			sessionKind: "project_lead",
			title: "Руководитель — Closo",
			updatedAt: 500,
		});
		const result = buildWorkspacesOverview({
			sessionProjects: [closoFolder],
			projectSessions: new Map([
				[
					"p-closo",
					[
						lead,
						session("s1", { updatedAt: 300 }),
						session("s2", { updatedAt: 400, status: "running" }),
						session("sub", { parentSessionId: "s1", updatedAt: 999 }),
						session("arch", {
							relationType: "archive",
							updatedAt: 999,
						}),
						session("s3", { updatedAt: 200 }),
						session("s4", { updatedAt: 100 }),
						session("s5", { updatedAt: 90 }),
						session("s6", { updatedAt: 80 }),
					],
				],
			]),
			hostProjects: [
				{
					projectKey: "host-closo",
					name: "closo",
					repoPath: "/work/closo/",
				} as HostProjectItem,
			],
			workspaces: [workspace("ws-host-closo", "host-closo")],
		});

		expect(result.projects).toHaveLength(1);
		const card = result.projects[0];
		if (!card) throw new Error("expected a project card");
		expect(card.lead?.sessionId).toBe("lead-closo");
		expect(card.hostProjectId).toBe("host-closo");
		expect(card.totalSessions).toBe(6);
		expect(card.recentSessions.map((row) => row.sessionId)).toEqual([
			"s2",
			"s1",
			"s3",
			"s4",
			"s5",
		]);
	});

	test("deduplicates standalone workspaces already attached to a project folder", () => {
		const result = buildWorkspacesOverview({
			sessionProjects: [closoFolder],
			projectSessions: new Map([
				[
					"p-closo",
					[
						session("lead-closo", {
							sessionKind: "project_lead",
							scopeId: "ws-lead",
						}),
						session("s1", { scopeId: "ws-in-folder" }),
					],
				],
			]),
			hostProjects: [],
			workspaces: [
				workspace("ws-in-folder", null),
				workspace("ws-lead", null),
				workspace("ws-free", null),
				workspace("ws-free", null),
			],
		});
		expect(result.standaloneWorkspaces.map((row) => row.id)).toEqual([
			"ws-free",
		]);
	});

	test("filters sessions by search and status, hiding projects with no matches", () => {
		const result = buildWorkspacesOverview({
			sessionProjects: [
				closoFolder,
				{
					...closoFolder,
					id: "p-integra",
					name: "Integra",
					leadSessionId: null,
				},
			],
			projectSessions: new Map([
				["p-closo", [session("fix-login", { status: "awaiting_input" })]],
				["p-integra", [session("deploy", { status: "running" })]],
			]),
			hostProjects: [],
			workspaces: [],
			searchQuery: "fix",
			statusFilters: ["attention"],
		});
		expect(result.projects.map((project) => project.name)).toEqual(["Closo"]);
		expect(result.projects[0]?.recentSessions[0]?.sessionId).toBe("fix-login");
	});

	test("drops empty migration session shells and title duplicates while keeping real chats and repo workspaces", () => {
		const _unassignedReal = session("real-free", {
			projectId: null,
			scopeId: "ws-real-free",
			title: "Вопрос по балансу",
		});
		const result = buildWorkspacesOverview({
			sessionProjects: [closoFolder],
			projectSessions: new Map([
				[
					"p-closo",
					[
						session("lead-closo", { sessionKind: "project_lead" }),
						session("atlas", {
							scopeId: "ws-atlas",
							title: "  closo: Атлас и ClickUp ",
						}),
						session("payments", {
							scopeId: "ws-payments",
							title: "closo: Платежи",
							relationType: "archive",
						}),
					],
				],
			]),
			hostProjects: [],
			workspaces: [
				{
					...workspace("ws-atlas-stub", null),
					name: "closo: Атлас и ClickUp",
					hostType: "local-device",
				},
				{
					...workspace("ws-payments-stub", null),
					name: "closo: Платежи",
					hostType: "local-device",
				},
				{
					...workspace("ws-empty-shell", null),
					name: "closo-clickup-2",
					hostType: "local-device",
				},
				{
					...workspace("ws-real-free", null),
					name: "Вопрос по балансу",
					hostType: "local-device",
				},
				{
					...workspace("ws-repo", "repo-1"),
					name: "closo: Платежи",
					type: "worktree",
				},
			],
			chatWorkspaceIds: new Set(["ws-atlas", "ws-real-free"]),
		});

		expect(result.standaloneWorkspaces.map((row) => row.id)).toEqual([
			"ws-real-free",
		]);
	});

	test("treats a root session titled like a project lead as the lead instead of offering to assign one", () => {
		const result = buildWorkspacesOverview({
			sessionProjects: [{ ...closoFolder, leadSessionId: null }],
			projectSessions: new Map([
				[
					"p-closo",
					[
						session("titled-lead", {
							title: "Руководитель — Closo",
							updatedAt: 500,
						}),
						session("regular", { title: "Fix bug", updatedAt: 300 }),
					],
				],
			]),
			hostProjects: [],
			workspaces: [],
		});
		const card = result.projects[0];
		expect(card?.lead?.sessionId).toBe("titled-lead");
		expect(card?.recentSessions.map((row) => row.sessionId)).toEqual([
			"regular",
		]);
	});

	test("nests sub-sessions under their root and omits empty UUID technical stubs", () => {
		const result = buildWorkspacesOverview({
			sessionProjects: [closoFolder],
			projectSessions: new Map([
				[
					"p-closo",
					[
						session("lead-closo", { sessionKind: "project_lead" }),
						session("root", { title: "Атлас и ClickUp", updatedAt: 300 }),
						session("child-1", {
							parentSessionId: "root",
							relationType: "subagent",
							title: "Проверка API",
							updatedAt: 350,
						}),
						session("02571169-ce39-4a11-9c22-111111111111", {
							title: "02571169-ce39-4a11-9c22-111111111111",
							hasUserMessages: false,
						}),
					],
				],
			]),
			hostProjects: [],
			workspaces: [],
		});
		const card = result.projects[0];
		expect(card?.totalSessions).toBe(1);
		expect(card?.recentSessionNodes).toHaveLength(1);
		expect(
			card?.recentSessionNodes[0]?.children.map((row) => row.sessionId),
		).toEqual(["child-1"]);
	});
});
