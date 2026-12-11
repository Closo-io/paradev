import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ChatRuntime } from "@superset/chat-runtime";
import { FakeHarness } from "@superset/chat-runtime";
import { createTestRuntime, waitFor } from "@superset/chat-runtime/testing";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { createChatSessionInWorkspace } from "../sessions/session-service";
import { sessionsRouter } from "../sessions/sessions";
import { sessionProjectsRouter } from "./session-projects";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

let home: string;
let runtime: ChatRuntime;
let db: HostDb;
let ctx: HostServiceContext;
let caller: ReturnType<typeof sessionProjectsRouter.createCaller>;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "session-projects-test-"));
	process.env.SUPERSET_HOME_DIR = home;
	const sqlite = new Database(":memory:");
	db = drizzle(sqlite, { schema }) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	db.insert(schema.workspaces)
		.values({
			id: WORKSPACE,
			projectId: null,
			worktreePath: "/repo",
			branch: "main",
			name: "fixture",
			type: "session",
		})
		.run();
	db.insert(schema.hostAgentConfigs)
		.values({
			id: "claude-config",
			presetId: "claude",
			command: "claude",
			promptTransport: "argv",
			label: "Claude",
			displayOrder: 0,
		})
		.run();
	runtime = createTestRuntime({
		harnesses: new Map([
			[
				"claude-acp",
				() =>
					new FakeHarness({
						start: [
							{
								kind: "session",
								session: {
									status: "idle",
									harnessSessionId: crypto.randomUUID(),
								},
							},
						],
						turns: [[], []],
					}),
			],
		]),
	});
	ctx = {
		db,
		organizationId: "00000000-0000-4000-8000-000000000000",
		runtime: { chat: () => runtime },
		terminalAgentStore: new TerminalAgentStore(),
		eventBus: { broadcastWorkspaceChanged() {} },
		isAuthenticated: true,
	} as unknown as HostServiceContext;
	caller = sessionProjectsRouter.createCaller(ctx);
});

afterEach(async () => {
	await runtime.dispose();
	rmSync(home, { recursive: true, force: true });
});

describe("sessionProjects lead", () => {
	test("creates a dedicated project_lead session idempotently", async () => {
		const project = await caller.create({
			name: "Closo",
			path: join(home, "closo"),
			repositoryPaths: ["/repo"],
		});

		const created = await caller.createLead({ projectId: project.id });
		expect(created.created).toBe(true);
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);

		const lead = runtime.commands.getSession({
			sessionId: created.sessionId,
		}).session;
		expect(lead).toMatchObject({
			projectId: project.id,
			sessionKind: "project_lead",
			parentSessionId: null,
			relationType: "root",
		});

		const again = await caller.createLead({ projectId: project.id });
		expect(again).toEqual({
			workspaceId: created.workspaceId,
			sessionId: created.sessionId,
			created: false,
		});
	});

	test("refuses to turn an existing dialog into a lead or to nest a lead", async () => {
		const project = await caller.create({
			name: "Closo",
			path: join(home, "closo"),
			repositoryPaths: ["/repo"],
		});
		const dialog = await createChatSessionInWorkspace(ctx, {
			workspaceId: WORKSPACE,
			agent: "claude-config",
			projectId: project.id,
		});
		await waitFor(
			() => runtime.live.get(dialog.sessionId)?.state.status === "idle",
		);

		await expect(
			caller.setLead({
				projectId: project.id,
				leadSessionId: dialog.sessionId,
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		const lead = await caller.createLead({ projectId: project.id });
		const organize = sessionsRouter.createCaller(ctx).organize;
		await expect(
			organize({
				workspaceId: lead.workspaceId,
				sessionId: lead.sessionId,
				parentSessionId: dialog.sessionId,
			}),
		).rejects.toThrow("A project lead cannot be nested under another session");
		await expect(
			organize({
				workspaceId: lead.workspaceId,
				sessionId: lead.sessionId,
				sessionKind: "dialog",
			}),
		).rejects.toThrow("A project lead's kind cannot be changed");
	});
});
