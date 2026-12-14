import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { CLOSO_DEFAULT_PROFILE } from "@superset/shared/organization-profile";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { ReactNode } from "react";
import type {
	ProjectSession,
	SessionProject,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { useThemeStore } from "renderer/stores/theme/store";
import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";
import type { OverviewProject } from "../../utils/buildWorkspacesOverview";
import { ProjectOverviewCard } from "./components/ProjectOverviewCard";
import { StandaloneSessionsSection } from "./components/StandaloneSessionsSection";

const ORG = "11111111-0000-4000-8000-000000000000";

const _ORG = "11111111-0000-4000-8000-000000000000";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const folderProject: SessionProject = {
	id: "p-closo",
	name: "Closo",
	path: "/work/closo",
	repositoryPaths: [],
	leadSessionId: "lead-1",
	icon: null,
	iconUrl: null,
	color: null,
	createdAt: 1,
	updatedAt: 1,
};

const chatSession = (
	sessionId: string,
	title: string,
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
	title,
	customTitle: null,
	queuedCount: 0,
	updatedAt: Date.now() - 60_000,
	closedAt: 0,
	closedByUser: false,
	lastReadAt: null,
	live: true,
	...overrides,
});

beforeEach(() => {
	useThemeStore.setState({
		activeThemeId: "light",
		customThemes: [],
		systemLightThemeId: "light",
		systemDarkThemeId: "dark",
	});
});

afterEach(cleanup);

async function renderWithRouter(node: ReactNode) {
	const rootRoute = createRootRoute({ component: () => node });
	const workspaceRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/workspace/$workspaceId",
		component: () => null,
	});
	const projectRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/session-projects/$projectId",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([workspaceRoute, projectRoute]),
		history: createMemoryHistory({ initialEntries: ["/workspaces"] }),
	});
	let view!: ReturnType<typeof render>;
	await act(async () => {
		view = render(
			<QueryClientProvider client={new QueryClient()}>
				<LocalHostServiceContext.Provider
					value={
						{
							machineId: "m1",
							activeHostUrl: null,
							activeOrganizationId: ORG,
							activeOrganizationName: "Closo",
							hostServiceStatus: "stopped",
							waitForHostReady: async () => {},
						} as never
					}
				>
					<RouterProvider router={router} />
				</LocalHostServiceContext.Provider>
			</QueryClientProvider>,
		);
		await router.latestLoadPromise;
	});
	return { router, ...view };
}

describe("WorkspacesOverview components", () => {
	test("renders the project card with its lead, recent sessions, and standalone section", async () => {
		const lead = chatSession("lead-1", "Руководитель — Closo", {
			sessionKind: "project_lead",
			status: "awaiting_input",
		});
		const recent = chatSession("s-1", "Fix login redirect", {
			updatedAt: Date.now() - 5 * 60_000,
		});
		const overviewProject: OverviewProject = {
			key: "p-closo",
			kind: "folder",
			sessionProject: folderProject,
			hostProjectId: null,
			name: "Closo",
			iconUrl: null,
			icon: null,
			color: CLOSO_DEFAULT_PROFILE.themes.light?.ui.primary ?? null,
			lead,
			leadSessionId: lead.sessionId,
			recentSessions: [recent],
			recentSessionNodes: [{ ...recent, children: [] }],
			totalSessions: 4,
			activeSessions: 2,
			workspaces: [],
			lastActivityAt: Date.now(),
		};
		const standalone = [
			{
				id: "ws-free",
				name: "Quick Kimi question",
				hostName: "This device",
				hostType: "local-device",
				agentStatus: "idle",
				createdAt: new Date(),
			} as AccessibleV2Workspace,
		];

		const { router } = await renderWithRouter(
			<>
				<ProjectOverviewCard project={overviewProject} />
				<StandaloneSessionsSection workspaces={standalone} />
			</>,
		);

		expect(screen.getByText("Closo")).toBeTruthy();
		expect(screen.getByText("Project lead")).toBeTruthy();
		expect(screen.getByText("Руководитель — Closo")).toBeTruthy();
		expect(screen.getByText("Fix login redirect")).toBeTruthy();
		expect(screen.getByText("5 minutes ago")).toBeTruthy();
		expect(screen.getByRole("button", { name: /All sessions/ })).toBeTruthy();
		expect(screen.getByText("Sessions without a project")).toBeTruthy();
		expect(screen.getByText("Quick Kimi question")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Closo" }));
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
		expect(router.state.location.pathname).toContain(
			"/session-projects/p-closo",
		);
	});

	test("shows an empty state when there are no standalone sessions", async () => {
		await renderWithRouter(<StandaloneSessionsSection workspaces={[]} />);
		expect(screen.getByText(/No standalone sessions yet/)).toBeTruthy();
	});
});
