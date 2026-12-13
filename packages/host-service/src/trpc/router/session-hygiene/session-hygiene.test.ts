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
import { createTestRuntime } from "@superset/chat-runtime/testing";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { sessionProjectsRouter } from "../session-projects/session-projects";
import { sessionHygieneRouter } from "./session-hygiene";
import { sessionRulesRouter } from "./session-rules";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

let home: string;
let runtime: ChatRuntime;
let db: HostDb;
let ctx: HostServiceContext;
let rulesCaller: ReturnType<typeof sessionRulesRouter.createCaller>;
let hygieneCaller: ReturnType<typeof sessionHygieneRouter.createCaller>;
let projectId: string;
let leadId: string;

beforeEach(async () => {
	home = mkdtempSync(join(tmpdir(), "session-hygiene-test-"));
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
	rulesCaller = sessionRulesRouter.createCaller(ctx);
	hygieneCaller = sessionHygieneRouter.createCaller(ctx);
	projectId = (
		await sessionProjectsRouter
			.createCaller(ctx)
			.create({ name: "Closo", path: home })
	).id;
	leadId = (
		await sessionProjectsRouter.createCaller(ctx).createLead({ projectId })
	).sessionId;
});

afterEach(async () => {
	await runtime?.dispose();
	rmSync(home, { recursive: true, force: true });
});

describe("sessionRules and sessionHygiene", () => {
	test("generates default rules from roots, applies audit fixes, and undoes with conflict protection", async () => {
		const base = {
			scopeId: WORKSPACE,
			harness: "kimi-acp",
			projectId,
			epoch: "e1",
			status: "idle" as const,
		};
		runtime.db
			.insert(chatSessionsLocal)
			.values([
				{ ...base, sessionId: "infra", title: "Инфра: выкладки", updatedAt: 1 },
				{
					...base,
					sessionId: "raw",
					title: "Continue the work from a previous chat…",
					harnessSessionId: "native-raw",
					updatedAt: 2,
				},
				{
					...base,
					sessionId: "orphan",
					title: "Брошенная задача",
					parentSessionId: "archived-parent",
					relationType: "subagent",
					updatedAt: 3,
				},
				{
					...base,
					sessionId: "archived-parent",
					title: "Старый родитель",
					relationType: "archive",
					closedByUser: true,
					updatedAt: 0,
				},
			])
			.run();
		runtime.db
			.insert(chatJournal)
			.values({
				sessionId: "raw",
				epoch: "e1",
				seq: 0,
				ts: 1,
				eventJson: JSON.stringify({
					type: "item",
					item: {
						kind: "user_message",
						content: [{ type: "text", text: "Настроить автодеплой API" }],
					},
				}),
			})
			.run();

		const defaults = await rulesCaller.get({ projectId });
		expect(defaults.isDefault).toBe(true);
		expect(defaults.mapMarkdown).toContain("Инфра");
		const updated = await rulesCaller.update({
			projectId,
			businessPrefix: "closo",
			customInstructions: "Без (fork) и v2",
		});
		expect(updated).toMatchObject({
			businessPrefix: "closo",
			customInstructions: "Без (fork) и v2",
			isDefault: false,
		});

		const proposals = await hygieneCaller.audit({ projectId });
		expect(proposals.find((p) => p.sessionId === "raw")).toMatchObject({
			action: "rename",
			suggestedTitle: "closo: Настроить автодеплой API",
		});
		expect(proposals.find((p) => p.sessionId === "orphan")).toMatchObject({
			action: "reparent",
			suggestedParentId: null,
		});

		const applied = await hygieneCaller.applyFixes({
			projectId,
			proposals,
			actor: "user",
		});
		expect(applied.count).toBeGreaterThanOrEqual(2);
		expect(runtime.sessions.get("raw")?.customTitle).toBe(
			"closo: Настроить автодеплой API",
		);
		const leadNotices = runtime.db
			.select()
			.from(chatJournal)
			.where(eq(chatJournal.sessionId, leadId))
			.all()
			.filter((row) => row.eventJson.includes(applied.changeSetId));
		expect(leadNotices).toHaveLength(1);

		const rawItem = applied.items.find((item) => item.sessionId === "raw");
		const orphanItem = applied.items.find(
			(item) => item.sessionId === "orphan",
		);
		expect(rawItem && orphanItem).toBeTruthy();
		if (!rawItem || !orphanItem) return;

		runtime.db
			.update(chatSessionsLocal)
			.set({
				title: "Ручная правка владельца",
				customTitle: "Ручная правка владельца",
			})
			.where(eq(chatSessionsLocal.sessionId, "raw"))
			.run();
		expect(
			hygieneCaller.undoItem({ changeItemId: rawItem.id }),
		).rejects.toMatchObject({
			code: "CONFLICT",
		});
		expect(runtime.sessions.get("raw")?.customTitle).toBe(
			"Ручная правка владельца",
		);

		const setResult = await hygieneCaller.undoSet({
			changeSetId: applied.changeSetId,
		});
		expect(setResult.undoneItemIds).toContain(orphanItem.id);
		expect(setResult.conflicts.map((c) => c.itemId)).toContain(rawItem.id);
		expect(runtime.sessions.get("orphan")?.parentSessionId).toBe(
			"archived-parent",
		);
		const set = runtime.db
			.select()
			.from(sessionChangeSets)
			.where(eq(sessionChangeSets.id, applied.changeSetId))
			.get();
		expect(set?.undoneAt).toBeNull();
	});
});
