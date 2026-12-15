import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ChatRuntime } from "@superset/chat-runtime";
import {
	chatJournal,
	chatSessionsLocal,
	FakeHarness,
	sessionChangeSets,
} from "@superset/chat-runtime";
import { createTestRuntime, waitFor } from "@superset/chat-runtime/testing";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import { TerminalAgentStore } from "../terminal-agents";
import { runSessionAudit } from "../trpc/router/session-hygiene/hygiene-service";
import { sessionProjectsRouter } from "../trpc/router/session-projects/session-projects";
import type { HostServiceContext } from "../types";
import { SessionHygieneScheduler } from "./sessionHygieneScheduler";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

let home: string;
let runtime: ChatRuntime;
let db: HostDb;
let ctx: HostServiceContext;
let projectId: string;

beforeEach(async () => {
	home = mkdtempSync(join(tmpdir(), "hygiene-scheduler-test-"));
	process.env.SUPERSET_HOME_DIR = home;
	const sqlite = new Database(":memory:");
	db = drizzle(sqlite, { schema }) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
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
			id: "kimi-config",
			presetId: "kimi",
			command: "kimi",
			promptTransport: "argv",
			label: "Kimi",
			displayOrder: 0,
		})
		.run();
	runtime = createTestRuntime({
		harnesses: new Map([
			[
				"kimi-acp",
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
	projectId = (
		await sessionProjectsRouter
			.createCaller(ctx)
			.create({ name: "Closo", path: home })
	).id;
	await sessionProjectsRouter.createCaller(ctx).createLead({ projectId });
});

afterEach(async () => {
	await runtime?.dispose();
	rmSync(home, { recursive: true, force: true });
});

describe("SessionHygieneScheduler", () => {
	test("an oversized audit stays available for review without a partial automatic change", async () => {
		runtime.db
			.insert(chatSessionsLocal)
			.values(
				Array.from({ length: 51 }, (_, i) => ({
					sessionId: `stub-${i}`,
					scopeId: WORKSPACE,
					harness: "kimi-acp",
					projectId,
					epoch: "e1",
					status: "idle" as const,
					title: "Continue the work from a previous chat…",
					updatedAt: 1,
				})),
			)
			.run();
		const scheduler = new SessionHygieneScheduler({ ctx, sweepIntervalMs: 0 });
		try {
			const safe = runSessionAudit(ctx, projectId).filter(
				(p) => p.risk === "safe",
			);
			expect(safe.length).toBeGreaterThan(50);
			await scheduler.auditProject(projectId, "sweep");
			expect(
				runtime.db
					.select()
					.from(sessionChangeSets)
					.all()
					.filter((change) => change.actor === "automation"),
			).toHaveLength(0);
		} finally {
			scheduler.dispose();
		}
	});

	test("debounced auto_safe audit fixes safe titles and records an automation change set", async () => {
		runtime.db
			.insert(chatSessionsLocal)
			.values({
				sessionId: "long-title",
				scopeId: WORKSPACE,
				harness: "kimi-acp",
				projectId,
				epoch: "e1",
				status: "idle",
				title: "Continue the work from a previous chat…",
				updatedAt: 1,
			})
			.run();
		runtime.db
			.insert(chatJournal)
			.values({
				sessionId: "long-title",
				epoch: "e1",
				seq: 0,
				ts: 1,
				eventJson: JSON.stringify({
					type: "item",
					item: {
						kind: "user_message",
						content: [{ type: "text", text: "Проверить релиз API" }],
					},
				}),
			})
			.run();
		const scheduler = new SessionHygieneScheduler({
			ctx,
			debounceMs: 10,
			sweepIntervalMs: null,
		});
		try {
			scheduler.scheduleProject(projectId);
			await waitFor(() =>
				runtime.db
					.select()
					.from(sessionChangeSets)
					.where(eq(sessionChangeSets.projectId, projectId))
					.all()
					.some((set) => set.actor === "automation"),
			);
			const row = runtime.sessions.get("long-title");
			expect(row?.customTitle).toBeTruthy();
			expect(row?.customTitle).not.toContain("Continue the work");
		} finally {
			scheduler.dispose();
		}
	});
});
