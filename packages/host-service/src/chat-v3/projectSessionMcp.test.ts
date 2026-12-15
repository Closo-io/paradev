import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ChatRuntime } from "@superset/chat-runtime";
import { chatSessionsLocal, FakeHarness } from "@superset/chat-runtime";
import { createTestRuntime } from "@superset/chat-runtime/testing";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import { TerminalAgentStore } from "../terminal-agents";
import { sessionProjectsRouter } from "../trpc/router/session-projects/session-projects";
import type { HostServiceContext } from "../types";
import {
	delegateProjectTask,
	listProjectSessions,
	organizeProjectSessions,
	ProjectSessionMcpService,
	readProjectSession,
	sendProjectSessionMessage,
} from "./projectSessionMcp";

const WORKSPACE_A = "11111111-1111-4111-8111-111111111111";
const WORKSPACE_B = "22222222-2222-4222-8222-222222222222";

let home: string;
let runtime: ChatRuntime;
let db: HostDb;
let ctx: HostServiceContext;
let projectId: string;
let otherProjectId: string;
let leadId: string;
let childAId: string;
let grandchildBId: string;
let outsiderId: string;

beforeEach(async () => {
	home = mkdtempSync(join(tmpdir(), "project-mcp-test-"));
	process.env.SUPERSET_HOME_DIR = home;
	const sqlite = new Database(":memory:");
	db = drizzle(sqlite, { schema }) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
	});
	for (const [id, name] of [
		[WORKSPACE_A, "ws-a"],
		[WORKSPACE_B, "ws-b"],
	] as const) {
		db.insert(schema.workspaces)
			.values({
				id,
				projectId: null,
				worktreePath: `/repo/${name}`,
				branch: "main",
				name,
				type: "session",
			})
			.run();
	}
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
						turns: [[], [], [], []],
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
	const projects = sessionProjectsRouter.createCaller(ctx);
	projectId = (
		await projects.create({ name: "Closo", path: join(home, "closo") })
	).id;
	otherProjectId = (
		await projects.create({ name: "Other", path: join(home, "other") })
	).id;
	const lead = await projects.createLead({ projectId });
	leadId = lead.sessionId;
	childAId = runtime.commands.createSession({
		commandId: crypto.randomUUID(),
		scopeId: WORKSPACE_A,
		cwd: "/repo/ws-a",
		harness: "kimi-acp",
		projectId,
		hierarchy: {
			parentSessionId: leadId,
			relationType: "subagent",
			source: "test",
		},
	}).sessionId;
	grandchildBId = runtime.commands.createSession({
		commandId: crypto.randomUUID(),
		scopeId: WORKSPACE_B,
		cwd: "/repo/ws-b",
		harness: "kimi-acp",
		projectId,
		hierarchy: {
			parentSessionId: childAId,
			relationType: "subagent",
			source: "test",
		},
	}).sessionId;
	outsiderId = runtime.commands.createSession({
		commandId: crypto.randomUUID(),
		scopeId: WORKSPACE_B,
		cwd: "/repo/ws-b",
		harness: "kimi-acp",
		projectId: otherProjectId,
	}).sessionId;
});

afterEach(async () => {
	await runtime?.dispose();
	rmSync(home, { recursive: true, force: true });
});

describe("project session MCP tools", () => {
	test("lists the full project tree across workspaces and excludes other projects", async () => {
		const service = new ProjectSessionMcpService({
			ctx,
			baseUrl: "http://127.0.0.1:48018",
		});
		const servers = service.serverForSession(leadId);
		expect(servers).toHaveLength(1);
		const token = servers[0]?.headers[0]?.value.replace("Bearer ", "") ?? "";
		const call = async (body: unknown, auth = token) =>
			service.handleHttp(
				new Request("http://127.0.0.1:48018/mcp/project-sessions", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						...(auth ? { authorization: `Bearer ${auth}` } : {}),
					},
					body: JSON.stringify(body),
				}),
			);

		expect(
			(await call({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "")).status,
		).toBe(401);
		const list = (await (
			await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })
		).json()) as { result: { tools: Array<{ name: string }> } };
		expect(
			list.result.tools.map((tool: { name: string }) => tool.name),
		).toEqual([
			"list_project_sessions",
			"organize_project_sessions",
			"delegate_task",
			"send_session_message",
			"read_session",
			"get_session_rules",
			"update_session_rules",
			"audit_session_structure",
			"apply_session_fixes",
			"undo_session_change",
			"request_coordinator",
			"my_coordinator_requests",
		]);

		const audit = (await (
			await call({
				jsonrpc: "2.0",
				id: 4,
				method: "tools/call",
				params: { name: "audit_session_structure", arguments: {} },
			})
		).json()) as { result: { structuredContent: { proposals: unknown[] } } };
		expect(Array.isArray(audit.result.structuredContent.proposals)).toBe(true);
		const listed = (await (
			await call({
				jsonrpc: "2.0",
				id: 3,
				method: "tools/call",
				params: { name: "list_project_sessions", arguments: {} },
			})
		).json()) as {
			result: {
				structuredContent: {
					total: number;
					sessions: Array<{
						sessionId: string;
						depth: number;
						workspaceId: string;
					}>;
				};
			};
		};
		const result = listed.result.structuredContent;
		expect(result.total).toBe(3);
		expect(
			result.sessions.map((s: { sessionId: string; depth: number }) => [
				s.sessionId,
				s.depth,
			]),
		).toEqual([
			[leadId, 0],
			[childAId, 1],
			[grandchildBId, 2],
		]);
		expect(result.sessions[2]?.workspaceId).toBe(WORKSPACE_B);
	});

	test("a continuation with a different native conversation keeps its parent visible", () => {
		runtime.db
			.update(chatSessionsLocal)
			.set({ harnessSessionId: "native-parent" })
			.where(eq(chatSessionsLocal.sessionId, childAId))
			.run();
		runtime.db
			.update(chatSessionsLocal)
			.set({ harnessSessionId: "native-child", relationType: "continuation" })
			.where(eq(chatSessionsLocal.sessionId, grandchildBId))
			.run();
		const result = listProjectSessions(runtime, projectId, {});
		expect(result.sessions.map((s) => s.sessionId)).toEqual([
			leadId,
			childAId,
			grandchildBId,
		]);
		expect(result.sessions[2]?.depth).toBe(2);
	});
	test("reorganizes, renames and archives sessions, rejecting cycles and foreign sessions", async () => {
		await organizeProjectSessions(runtime, projectId, {
			operations: [
				{ sessionId: childAId, parentSessionId: null, title: "Root task" },
				{ sessionId: grandchildBId, parentSessionId: childAId },
			],
		});
		expect(
			runtime.commands.getSession({ sessionId: childAId }).session,
		).toMatchObject({
			parentSessionId: null,
			relationType: "root",
			customTitle: "Root task",
		});
		expect(
			runtime.commands.getSession({ sessionId: grandchildBId }).session,
		).toMatchObject({
			parentSessionId: childAId,
			relationType: "subagent",
		});

		expect(
			organizeProjectSessions(runtime, projectId, {
				operations: [{ sessionId: childAId, parentSessionId: grandchildBId }],
			}),
		).rejects.toThrow(/cycle/);
		expect(
			organizeProjectSessions(runtime, projectId, {
				operations: [{ sessionId: outsiderId, parentSessionId: null }],
			}),
		).rejects.toThrow(/does not belong/);

		await organizeProjectSessions(runtime, projectId, {
			operations: [{ sessionId: childAId, archived: true }],
		});
		expect(
			runtime.commands.getSession({ sessionId: childAId }).session,
		).toMatchObject({
			relationType: "archive",
			parentSessionId: null,
			closedByUser: true,
		});
	});

	test("sends messages and reads session history within the project scope", async () => {
		const sent = await sendProjectSessionMessage(ctx, projectId, {
			sessionId: childAId,
			prompt: "Please summarize progress",
		});
		expect(sent.queued).toBe(false);
		expect(
			sendProjectSessionMessage(ctx, projectId, {
				sessionId: outsiderId,
				prompt: "Nope",
			}),
		).rejects.toThrow(/does not belong/);
		await new Promise((resolve) => setTimeout(resolve, 10));
		const read = readProjectSession(runtime, projectId, {
			sessionId: childAId,
		});
		expect(read.sessionId).toBe(childAId);
		expect(
			read.messages.some((m) => m.text.includes("summarize progress")),
		).toBe(true);
	});

	test("delegates a task as a child session in the project", async () => {
		const created = await delegateProjectTask(ctx, projectId, leadId, {
			title: "Audit auth flow",
			prompt: "Check the login handler",
			parentSessionId: childAId,
			workspaceId: WORKSPACE_A,
			agent: "kimi",
		});
		expect(created.workspaceId).toBe(WORKSPACE_A);
		expect(
			runtime.commands.getSession({ sessionId: created.sessionId }).session,
		).toMatchObject({
			projectId,
			parentSessionId: childAId,
			relationType: "subagent",
			title: "Audit auth flow",
		});
	});

	test("unassigned chats can request coordination but cannot use any project tools", async () => {
		runtime.db
			.update(chatSessionsLocal)
			.set({ projectId: null })
			.where(eq(chatSessionsLocal.sessionId, childAId))
			.run();
		const service = new ProjectSessionMcpService({ ctx });
		const auth = service.serverForSession(childAId)[0]?.headers[0]?.value ?? "";
		const call = async (name?: string, args: unknown = {}) => {
			const response = await service.handleHttp(
				new Request("http://localhost/mcp/project-sessions", {
					method: "POST",
					headers: { authorization: auth },
					body: JSON.stringify({
						id: 1,
						method: name ? "tools/call" : "tools/list",
						params: { name, arguments: args },
					}),
				}),
			);
			return (
				(await response.json()) as {
					result: {
						tools: { name: string }[];
						isError?: boolean;
						structuredContent?: unknown;
					};
				}
			).result;
		};
		expect((await call()).tools.map((t) => t.name)).toEqual([
			"request_coordinator",
			"my_coordinator_requests",
		]);
		expect((await call("list_project_sessions")).isError).toBe(true);
		expect(
			(
				await call("request_coordinator", {
					title: "Roadmap",
					outcome: "Align all projects",
				})
			).structuredContent,
		).toMatchObject({ status: "pending" });
		expect(
			(
				await call("request_coordinator", {
					title: "a",
					outcome: "b",
					sourceSessionId: outsiderId,
				})
			).isError,
		).toBe(true);
		runtime.db
			.update(chatSessionsLocal)
			.set({ closedByUser: true })
			.where(eq(chatSessionsLocal.sessionId, childAId))
			.run();
		expect((await call("my_coordinator_requests")).isError).toBe(true);
	});
});
