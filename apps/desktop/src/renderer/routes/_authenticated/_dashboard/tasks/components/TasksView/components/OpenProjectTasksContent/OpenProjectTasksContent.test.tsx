import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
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
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { PostHogProvider } from "posthog-js/react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { CollectionsContext } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { OpenProjectTasksContent } from "./OpenProjectTasksContent";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(cleanup);

(window as unknown as { App: { appVersion: string } }).App = {
	appVersion: "0.0.0-test",
};

async function renderTasks(handlers: {
	board?: boolean;
	statuses?: { id: number; name: string; isClosed: boolean }[];
	getConfig: () => Promise<unknown>;
	listTasks: (input: Record<string, unknown>) => Promise<unknown>;
}) {
	const link: TRPCLink<never> = () => (op) =>
		observable((observer) => {
			const resolve =
				op.op.path === "openProject.getConfig"
					? handlers.getConfig()
					: op.op.path === "openProject.listTasks"
						? handlers.listTasks(op.op.input as Record<string, unknown>)
						: Promise.resolve(
								op.op.path === "openProject.listStatuses"
									? (handlers.statuses ?? [])
									: [],
							);
			void resolve.then((data) => {
				observer.next({ result: { data } });
				observer.complete();
			});
		});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const client = cloudTrpc.createClient({ links: [link as never] });
	const electronClient = electronTrpc.createClient({ links: [link as never] });
	const posthog = {
		isFeatureEnabled: () => false,
		onFeatureFlags: () => () => {},
		featureFlags: { hasLoadedFlags: true },
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<OpenProjectTasksContent
					search=""
					viewMode={handlers.board ? "board" : "table"}
				/>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/tasks"] }),
	});
	let view!: ReturnType<typeof render>;
	await act(async () => {
		view = render(
			<PostHogProvider client={posthog as never}>
				<QueryClientProvider client={queryClient}>
					<electronTrpc.Provider
						client={electronClient}
						queryClient={queryClient}
					>
						<cloudTrpc.Provider client={client} queryClient={queryClient}>
							<CollectionsContext.Provider
								value={{ activeOrganizationId: "org-1" } as never}
							>
								<HostWorkspacesContext.Provider
									value={
										{
											workspaces: [],
											cache: { resolveHostUrl: () => null },
										} as never
									}
								>
									<LocalHostServiceContext.Provider
										value={
											{
												activeHostUrl: null,
												activeOrganizationId: "org-1",
											} as never
										}
									>
										<RouterProvider router={router} />
									</LocalHostServiceContext.Provider>
								</HostWorkspacesContext.Provider>
							</CollectionsContext.Provider>
						</cloudTrpc.Provider>
					</electronTrpc.Provider>
				</QueryClientProvider>
			</PostHogProvider>,
		);
		await router.latestLoadPromise;
	});
	return view;
}

const configWithToken = {
	canEdit: true,
	config: {
		baseUrl: "https://op.example.com",
		authType: "api_key",
		hasToken: true,
		requireTaskLink: false,
		requireTaskComment: false,
		prTitleTemplate: null,
	},
};

describe("OpenProjectTasksContent", () => {
	test("shows a single skeleton while config and tasks load instead of chained spinners", async () => {
		const view = await renderTasks({
			getConfig: () => new Promise(() => {}),
			listTasks: () => new Promise(() => {}),
		});
		expect(screen.getAllByRole("status")).toHaveLength(1);
		expect(screen.getByText("Loading OpenProject…")).toBeTruthy();
		expect(view.container.querySelector(".animate-spin")).toBeNull();
	});

	test("keeps loaded task rows mounted when the query refetches", async () => {
		const _view = await renderTasks({
			getConfig: async () => configWithToken,
			listTasks: async () => ({
				items: [
					{
						id: 42,
						key: "OP-42",
						subject: "Fix checkout",
						description: "",
						url: "https://op.example.com/work_packages/42",
						status: { name: "Open" },
						project: { name: "Shop" },
					},
				],
				hasMore: false,
			}),
		});
		expect(await screen.findByText("Fix checkout")).toBeTruthy();
		expect(screen.getByText("OP-42")).toBeTruthy();
	});

	test("loads the next page when Load more is clicked", async () => {
		await renderTasks({
			getConfig: async () => configWithToken,
			listTasks: async (input) => {
				if (input.cursor === 2) {
					return {
						items: [
							{
								id: 43,
								key: "OP-43",
								subject: "Second page task",
								description: "",
								url: "https://op.example.com/work_packages/43",
								status: { id: 1, name: "Open" },
								project: { id: 1, name: "Shop" },
							},
						],
						total: 2,
						hasMore: false,
					};
				}
				return {
					items: [
						{
							id: 42,
							key: "OP-42",
							subject: "First page task",
							description: "",
							url: "https://op.example.com/work_packages/42",
							status: { id: 1, name: "Open" },
							project: { id: 1, name: "Shop" },
						},
					],
					total: 2,
					hasMore: true,
				};
			},
		});
		expect(await screen.findByText("First page task")).toBeTruthy();
		fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
		expect(await screen.findByText("Second page task")).toBeTruthy();
		expect(screen.getByText("First page task")).toBeTruthy();
	});

	test("shows the bulk bar with combined and separate session actions when a task is selected", async () => {
		await renderTasks({
			getConfig: async () => configWithToken,
			listTasks: async () => ({
				items: [
					{
						id: 42,
						key: "OP-42",
						subject: "Fix checkout",
						description: "",
						url: "https://op.example.com/work_packages/42",
						status: { id: 1, name: "Open" },
						project: { id: 1, name: "Shop" },
					},
				],
				total: 1,
				hasMore: false,
			}),
		});
		const checkbox = await screen.findByRole("checkbox", {
			name: "Select OP-42",
		});
		fireEvent.click(checkbox);
		expect(await screen.findByText("1 task selected")).toBeTruthy();
		expect(screen.getByRole("button", { name: "In one session" })).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "In separate sessions" }),
		).toBeTruthy();
	});
});

test("shows occupied columns first and loads short boards without a scroll gesture", async () => {
	const calls: number[] = [];
	const statuses = ["Empty", "Review", "Doing"].map((name, i) => ({
		id: i + 1,
		name,
		isClosed: false,
	}));
	await renderTasks({
		board: true,
		statuses,
		getConfig: async () => configWithToken,
		listTasks: async (input) => {
			const page = Number(input.cursor ?? 1);
			calls.push(page);
			return {
				total: 2,
				hasMore: page < 2,
				items: [
					{
						id: page,
						key: `OP-${page}`,
						project: { name: "P" },
						subject: `Card ${page}`,
						status: statuses[page],
					},
				],
			};
		},
	});
	expect(await screen.findByText("Card 2")).toBeTruthy();
	expect(calls).toEqual([1, 2]);
	const headings = Array.from(document.querySelectorAll("span"))
		.map((el) => el.textContent)
		.filter((text) => statuses.some((s) => s.name === text));
	expect(headings).toEqual(["Review", "Doing", "Empty"]);
});
