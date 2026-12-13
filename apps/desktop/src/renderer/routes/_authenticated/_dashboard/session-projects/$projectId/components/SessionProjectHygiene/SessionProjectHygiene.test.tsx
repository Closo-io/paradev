import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { useState } from "react";
import * as hostClientModule from "renderer/lib/host-service-client";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { SessionProjectHygiene } from "./SessionProjectHygiene";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const RULES = {
	projectId: "p-1",
	businessPrefix: "closo",
	mapMarkdown: "- Infra: deploys (repos: api)",
	customInstructions: "",
	autoFixMode: "auto_safe" as const,
	auditIntervalMinutes: 60,
	createdAt: 1,
	updatedAt: 1,
	isDefault: false,
};

const CHANGE_SET = {
	id: "cs-1",
	projectId: "p-1",
	actor: "automation" as const,
	summary: "Auto-fixed 1 session hygiene issue",
	createdAt: Date.now(),
	undoneAt: null,
	items: [
		{
			id: "item-1",
			sessionId: "s-1",
			sessionTitleSnapshot: "Old title",
			action: "rename" as const,
			reason: "Shorten title to 45 characters",
			beforeJson: "{}",
			afterJson: "{}",
			undoneAt: null,
		},
	],
};

let applyCalls: unknown[] = [];
let undoCalls: string[] = [];
let restoreClient: (() => void) | undefined;

beforeEach(() => {
	applyCalls = [];
	undoCalls = [];
	const _spy = hostClientModule.getHostServiceClientByUrl;
	const client = {
		sessionRules: {
			get: { query: async () => RULES },
			update: {
				mutate: async (input: Record<string, unknown>) => ({
					...RULES,
					...input,
				}),
			},
		},
		sessionHygiene: {
			audit: {
				mutate: async () => [
					{
						sessionId: "s-2",
						action: "rename",
						currentTitle: "тест",
						suggestedTitle: "closo: Починить вход",
						reason: "Replace raw or placeholder title",
						confidence: 0.9,
						risk: "safe",
					},
				],
			},
			applyFixes: {
				mutate: async (input: unknown) => {
					applyCalls.push(input);
					return { changeSetId: "cs-2", count: 1, items: [] };
				},
			},
			changes: { query: async () => [CHANGE_SET] },
			undoItem: {
				mutate: async ({ changeItemId }: { changeItemId: string }) => {
					undoCalls.push(changeItemId);
					return { itemId: changeItemId, undone: true };
				},
			},
			undoSet: { mutate: async () => ({ undoneItemIds: [], conflicts: [] }) },
		},
	};
	const mocked = spyOn(
		hostClientModule,
		"getHostServiceClientByUrl",
	).mockImplementation(() => client as never);
	restoreClient = () => mocked.mockRestore();
});

afterEach(() => {
	restoreClient?.();
	cleanup();
});

function Harness() {
	const [client] = useState(
		() =>
			new QueryClient({
				defaultOptions: { queries: { retry: false } },
			}),
	);
	return (
		<QueryClientProvider client={client}>
			<LocalHostServiceContext.Provider
				value={
					{
						machineId: "m1",
						activeHostUrl: "http://127.0.0.1:48018",
						activeOrganizationId: "org-1",
						activeOrganizationName: "Closo",
						hostServiceStatus: "running",
						waitForHostReady: async () => {},
					} as never
				}
			>
				<SessionProjectHygiene projectId="p-1" />
			</LocalHostServiceContext.Provider>
		</QueryClientProvider>
	);
}

describe("SessionProjectHygiene", () => {
	test("renders rules, runs audit, applies safe proposals, and undoes an item", async () => {
		await act(async () => {
			render(<Harness />);
		});
		expect(await screen.findByDisplayValue("closo")).toBeTruthy();
		expect(screen.getByText("Shorten title to 45 characters")).toBeTruthy();

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: /Check now/ }));
		});
		expect(await screen.findByText("closo: Починить вход")).toBeTruthy();

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: /Apply selected/ }));
		});
		expect(applyCalls).toHaveLength(1);
		expect((applyCalls[0] as { proposals: unknown[] }).proposals).toHaveLength(
			1,
		);

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: /Undo$/ }));
		});
		expect(undoCalls).toEqual(["item-1"]);
	});
});
