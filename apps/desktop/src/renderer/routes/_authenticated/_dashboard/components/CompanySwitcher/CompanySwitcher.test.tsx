import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { ReactNode } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { CollectionsContextType } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { CollectionsContext } from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { CompanySwitcher } from "./CompanySwitcher";

const ORG = "11111111-0000-4000-8000-000000000000";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(cleanup);

async function renderSwitcher(handlers: { onList: () => Promise<unknown> }) {
	const link: TRPCLink<never> = () => (op) =>
		observable((observer) => {
			if (op.op.path === "organization.list") {
				void handlers.onList().then(
					(data) => {
						observer.next({ result: { data } });
						observer.complete();
					},
					() => observer.complete(),
				);
				return;
			}
			observer.next({ result: { data: { summaries: {} } } });
			observer.complete();
		});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const client = cloudTrpc.createClient({ links: [link as never] });
	const electronClient = electronTrpc.createClient({ links: [link as never] });
	const router = createRouter({
		routeTree: createRootRoute({ component: () => <CompanySwitcher /> }),
		history: createMemoryHistory({ initialEntries: ["/workspaces"] }),
	});

	const wrap = (_node: ReactNode) => (
		<QueryClientProvider client={queryClient}>
			<electronTrpc.Provider client={electronClient} queryClient={queryClient}>
				<cloudTrpc.Provider client={client} queryClient={queryClient}>
					<CollectionsContext.Provider
						value={
							{
								activeOrganizationId: ORG,
								switchOrganization: async () => {},
							} as unknown as CollectionsContextType
						}
					>
						<HostWorkspacesContext.Provider
							value={{ workspaces: [], cache: {} } as never}
						>
							<LocalHostServiceContext.Provider
								value={
									{ activeOrganizationId: ORG, activeHostUrl: null } as never
								}
							>
								<RouterProvider router={router} />
							</LocalHostServiceContext.Provider>
						</HostWorkspacesContext.Provider>
					</CollectionsContext.Provider>
				</cloudTrpc.Provider>
			</electronTrpc.Provider>
		</QueryClientProvider>
	);

	let view!: ReturnType<typeof render>;
	await act(async () => {
		view = render(wrap(<CompanySwitcher />));
		await router.latestLoadPromise;
	});
	return view;
}

describe("CompanySwitcher", () => {
	test("keeps stable header space with skeletons before the org list resolves", async () => {
		const view = await renderSwitcher({
			onList: () => new Promise(() => {}),
		});
		expect(view.container.firstElementChild).not.toBeNull();
		expect(screen.queryByRole("button", { name: "Switch company" })).toBeNull();
		expect(view.container.querySelector(".animate-pulse")).not.toBeNull();
	});

	test("keeps company buttons mounted when the org list is cached", async () => {
		const orgs = [{ id: ORG, name: "Closo", slug: "closo" }];
		await renderSwitcher({
			onList: async () => orgs,
		});
		expect(await screen.findByText("Closo")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Switch company" })).toBeTruthy();
	});
});
