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
	sessionProjects,
} from "@superset/chat-runtime";
import { createTestRuntime, waitFor } from "@superset/chat-runtime/testing";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import { TerminalAgentStore } from "../terminal-agents";
import {
	companyDirectorRouter,
	getOrCreateCompanyDirector,
} from "../trpc/router/company-director";
import { sessionProjectsRouter } from "../trpc/router/session-projects/session-projects";
import { createChatSessionInWorkspace } from "../trpc/router/sessions/session-service";
import type { HostServiceContext } from "../types";
import {
	COMPANY_DIRECTOR_MCP_PATH,
	CompanyDirectorMcpService,
} from "./companyDirectorMcp";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

let home: string;
let runtime: ChatRuntime;
let ctx: HostServiceContext;
let service: CompanyDirectorMcpService;
let directorId: string;
let projectId: string;

function rpcRequest(
	token: string | null,
	method: string,
	params?: Record<string, unknown>,
	id = 1,
): Request {
	return new Request(`http://127.0.0.1:4879${COMPANY_DIRECTOR_MCP_PATH}`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method,
			...(params ? { params } : {}),
		}),
	});
}

async function callTool(
	token: string,
	name: string,
	args: Record<string, unknown> = {},
) {
	const response = await service.handleHttp(
		rpcRequest(token, "tools/call", { name, arguments: args }),
	);
	return (await response.json()) as {
		result: {
			isError?: boolean;
			structuredContent?: Record<string, unknown>;
			content?: Array<{ text: string }>;
		};
	};
}

beforeEach(async () => {
	home = mkdtempSync(join(tmpdir(), "company-director-mcp-test-"));
	process.env.SUPERSET_HOME_DIR = home;
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema }) as unknown as HostDb;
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
						turns: Array.from({ length: 10 }, () => []),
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
	const director = await getOrCreateCompanyDirector(ctx, {
		agent: "kimi-config",
	});
	directorId = director.sessionId;
	await waitFor(() => runtime.live.get(directorId)?.state.status === "idle");
	projectId = (
		await sessionProjectsRouter.createCaller(ctx).create({
			name: "Closo",
			path: join(home, "closo"),
		})
	).id;
	service = new CompanyDirectorMcpService({
		ctx,
		baseUrl: "http://127.0.0.1:4879",
	});
});

afterEach(async () => {
	await runtime.dispose();
	rmSync(home, { recursive: true, force: true });
});

describe("CompanyDirectorMcpService", () => {
	test("exposes its HTTP server only to active company_lead sessions", () => {
		const configs = service.serverForSession(directorId);
		expect(configs).toHaveLength(1);
		expect(configs[0]).toMatchObject({
			type: "http",
			name: "paradev-director",
			url: `http://127.0.0.1:4879${COMPANY_DIRECTOR_MCP_PATH}`,
		});
		const dialog = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: WORKSPACE,
			cwd: "/repo",
			harness: "kimi-acp",
		});
		expect(service.serverForSession(dialog.sessionId)).toEqual([]);
	});

	test("rejects requests without a valid bearer token", async () => {
		const response = await service.handleHttp(
			rpcRequest("wrong-token", "tools/list"),
		);
		expect(response.status).toBe(401);
	});

	test("lists the director tools", async () => {
		const token =
			service.serverForSession(directorId)[0]?.headers[0]?.value.slice(7) ?? "";
		const response = await service.handleHttp(rpcRequest(token, "tools/list"));
		const body = (await response.json()) as {
			result: { tools: Array<{ name: string }> };
		};
		expect(body.result.tools.map((tool) => tool.name)).toEqual([
			"suggest_review_rules",
			"inspect_workflow",
			"coordinator_board",
			"manage_goal",
			"list_company_overview",
			"create_project",
			"assign_project_lead",
			"move_sessions",
			"message_project_lead",
			"read_session",
			"propose_reorganization",
			"apply_reorganization",
			"undo_reorganization",
		]);
	});

	test("the coordinator can draft criteria but cannot enable its own reviews", async () => {
		const token =
			service.serverForSession(directorId)[0]?.headers[0]?.value.slice(7) ?? "";
		const saved = await callTool(token, "suggest_review_rules", {
			rules: "Review waiting sessions",
		});
		const caller = companyDirectorRouter.createCaller(ctx);
		expect(await caller.schedule()).toMatchObject({
			schedule: null,
			draft: { rules: "Review waiting sessions" },
		});
		await caller.setSchedule({
			sessionId: directorId,
			enabled: false,
			intervalMinutes: 60,
			dailyLimit: 2,
			startHour: 8,
			endHour: 18,
			rules: "Review waiting sessions",
		});
		expect(await caller.schedule()).toMatchObject({
			schedule: { enabled: false },
			draft: null,
		});
		expect(saved.result.structuredContent).toEqual({
			draft: true,
			scheduleChanged: false,
		});
		const rejected = await callTool(token, "suggest_review_rules", {
			rules: "review",
			enabled: true,
		});
		expect(rejected.result.isError).toBe(true);
	});
	test("coordinator tools read back a saved long-range objective", async () => {
		const token =
			service.serverForSession(directorId)[0]?.headers[0]?.value.slice(7) ?? "";
		const created = await callTool(token, "manage_goal", {
			action: "create",
			title: "Audit",
			cadence: "monthly",
			projectId: null,
			dueAt: null,
		});
		expect(created.result.isError).toBeUndefined();
		const audit = await callTool(token, "inspect_workflow", { limit: 1 });
		expect(audit.result.structuredContent?.sessions).toHaveLength(0);
		const board = await callTool(token, "coordinator_board");
		expect(board.result.structuredContent?.goals).toMatchObject([
			{ title: "Audit", cadence: "monthly" },
		]);
	});
	test("propose_reorganization stores a plan and appends a durable notice with companyDirectorPlanId", async () => {
		const token =
			service.serverForSession(directorId)[0]?.headers[0]?.value.slice(7) ?? "";
		const summary = "Создать проект «Маркетинг» и назначить руководителя.";
		const proposed = await callTool(token, "propose_reorganization", {
			title: "Организация маркетинга",
			summary,
			operations: [
				{
					kind: "create_project",
					label: "Создать проект «Маркетинг»",
					name: "Маркетинг",
				},
			],
		});
		expect(proposed.result.isError).toBeUndefined();
		const { planId, status, message } = proposed.result.structuredContent as {
			planId: string;
			status: string;
			message: string;
		};
		expect(status).toBe("proposed");
		expect(message).toContain("Не применяй сам");

		const router = companyDirectorRouter.createCaller(ctx);
		const plan = await router.getPlan({ planId });
		expect(plan).toMatchObject({
			id: planId,
			title: "Организация маркетинга",
			summary,
			status: "proposed",
			operations: [
				{
					kind: "create_project",
					label: "Создать проект «Маркетинг»",
				},
			],
		});

		const notices = runtime.db
			.select({ eventJson: chatJournal.eventJson })
			.from(chatJournal)
			.where(eq(chatJournal.sessionId, directorId))
			.all()
			.map((row) => JSON.parse(row.eventJson))
			.filter((event) => event.item?.kind === "notice");
		expect(
			notices.some(
				(event) =>
					event.item.text === summary &&
					event.item.companyDirectorPlanId === planId,
			),
		).toBe(true);

		const overview = await router.overview();
		expect(overview.director.status).toBe("plan_ready");

		const applied = await callTool(token, "apply_reorganization", { planId });
		expect(applied.result.structuredContent?.applied).toBe(1);
		const projects = runtime.db.select().from(sessionProjects).all();
		expect(projects.map((p) => p.name)).toContain("Маркетинг");
	});

	test("messages a project lead and moves sessions between projects", async () => {
		const token =
			service.serverForSession(directorId)[0]?.headers[0]?.value.slice(7) ?? "";
		const session = await createChatSessionInWorkspace(ctx, {
			workspaceId: WORKSPACE,
			agent: "kimi-config",
		});
		await waitFor(
			() => runtime.live.get(session.sessionId)?.state.status === "idle",
		);

		const messaged = await callTool(token, "message_project_lead", {
			projectId,
			prompt: "Собери статус по Closo",
		});
		const { sessionId: leadId } = messaged.result.structuredContent as {
			sessionId: string;
		};
		expect(
			runtime.commands.getSession({ sessionId: leadId }).session,
		).toMatchObject({
			sessionKind: "project_lead",
			projectId,
		});

		const moved = await callTool(token, "move_sessions", {
			sessionIds: [session.sessionId],
			targetProjectId: projectId,
			parentSessionId: leadId,
		});
		expect(moved.result.isError).toBeUndefined();
		expect(
			runtime.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, session.sessionId))
				.get(),
		).toMatchObject({
			projectId,
			parentSessionId: leadId,
			relationType: "subagent",
		});
	});
});
