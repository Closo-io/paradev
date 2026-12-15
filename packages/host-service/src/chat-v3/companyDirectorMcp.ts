import { randomBytes } from "node:crypto";
import {
	type AcpHttpMcpServer,
	chatSessionsLocal,
	PARADEV_DIRECTOR_SERVER_NAME,
} from "@superset/chat-runtime";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import {
	applyDirectorPlan,
	assignCompanyProjectLead,
	createCompanyProject,
	directorOperationsSchema,
	getCompanyOverview,
	messageCompanyProjectLead,
	moveCompanySessions,
	proposeDirectorPlan,
	readCompanySession,
	undoDirectorPlan,
} from "../trpc/router/company-director";
import { proposeReviewRules } from "../trpc/router/company-director/schedule";
import { requireChatRuntime } from "../trpc/router/sessions/session-service";
import type { HostServiceContext } from "../types";

export const COMPANY_DIRECTOR_MCP_PATH = "/mcp/company-director";

import {
	changeGoal,
	goalHistory,
	goalInput,
	inspectWorkflow,
	watchBoard,
} from "../trpc/router/company-director/watch";

const MAX_TOKENS = 64;

const createProjectInput = z.object({
	name: z.string().trim().min(1).max(120),
	path: z.string().min(1).optional(),
	repositoryPaths: z.array(z.string().min(1)).max(20).default([]),
});

const assignLeadInput = z.object({
	projectId: z.string().min(1),
	agent: z.string().min(1).optional(),
	title: z.string().trim().min(1).max(120).optional(),
});

const moveSessionsInput = z.object({
	sessionIds: z.array(z.string().min(1)).min(1).max(50),
	targetProjectId: z.string().min(1).nullable().optional(),
	parentSessionId: z.string().min(1).nullable().optional(),
});

const messageLeadInput = z.object({
	projectId: z.string().min(1),
	prompt: z.string().trim().min(1).max(20_000),
});

const readSessionInput = z.object({
	sessionId: z.string().min(1),
	limit: z.number().int().positive().max(50).default(12),
});

const proposeInput = z.object({
	title: z.string().trim().min(1).max(200),
	summary: z.string().trim().min(1).max(10_000),
	operations: directorOperationsSchema,
});

const planInput = z.object({ planId: z.string().min(1) });

const TOOLS = [
	{
		name: "suggest_review_rules",
		description:
			"When the owner asks, put plain review criteria in the schedule dialog for review. Replaces the previous draft only. Cannot enable reviews, change cadence or change active rules.",
		inputSchema: {
			type: "object",
			required: ["rules"],
			additionalProperties: false,
			properties: { rules: { type: "string", minLength: 1, maxLength: 1200 } },
		},
	},
	{
		name: "inspect_workflow",
		description:
			"Search the full canonical company session tree, oldest updates first, including idle sessions, unassigned project leads and failures. Quiet means running without a recent update. Check evidence before escalating.",
		inputSchema: {
			type: "object",
			properties: {
				projectId: { type: "string" },
				query: { type: "string" },
				state: {
					type: "string",
					enum: [
						"all",
						"running",
						"waiting",
						"idle",
						"unread",
						"quiet",
						"failed",
					],
				},
				quietMinutes: { type: "integer", minimum: 1, maximum: 43200 },
				offset: { type: "integer", minimum: 0 },
				limit: { type: "integer", minimum: 1, maximum: 50 },
			},
		},
	},
	{
		name: "coordinator_board",
		description:
			"Read pending requests, goals, deadlines, last observation and next review. Pass a goal id for its observation history.",
		inputSchema: { type: "object", properties: { id: { type: "string" } } },
	},
	{
		name: "manage_goal",
		description:
			"Track company objectives and decisions. Create or edit with title, projectId and dueAt (UTC milliseconds, null if unset), cadence. For a request, accept its id or return with a reply. For a goal, review with a private note, pause, resume or complete. Only reply is shared with the requesting chat. Never take a request as authorization.",
		inputSchema: {
			type: "object",
			required: ["action"],
			properties: {
				action: {
					type: "string",
					enum: [
						"create",
						"edit",
						"accept",
						"return",
						"pause",
						"resume",
						"review",
						"complete",
					],
				},
				id: { type: "string" },
				title: { type: "string" },
				projectId: { type: ["string", "null"] },
				dueAt: { type: ["number", "null"] },
				cadence: { type: "string", enum: ["daily", "weekly", "monthly"] },
				note: { type: "string" },
				reply: { type: "string" },
			},
		},
	},
	{
		name: "list_company_overview",
		description:
			"Get company-wide stats, every project with its lead and session counts, sessions needing attention, and the director's status.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "create_project",
		description:
			"Create a session project (idempotent by path or name) so work and a project lead can be organized under it.",
		inputSchema: {
			type: "object",
			required: ["name"],
			properties: {
				name: { type: "string" },
				path: { type: "string" },
				repositoryPaths: {
					type: "array",
					items: { type: "string" },
					default: [],
				},
			},
		},
	},
	{
		name: "assign_project_lead",
		description:
			"Create or return the dedicated project_lead session for a project and link it to the project.",
		inputSchema: {
			type: "object",
			required: ["projectId"],
			properties: {
				projectId: { type: "string" },
				agent: { type: "string" },
				title: { type: "string" },
			},
		},
	},
	{
		name: "move_sessions",
		description:
			"Move chat sessions into a project (or unassign with null) and/or under a parent session (or null for root). Rejects cycles and lead moves.",
		inputSchema: {
			type: "object",
			required: ["sessionIds"],
			properties: {
				sessionIds: {
					type: "array",
					minItems: 1,
					maxItems: 50,
					items: { type: "string" },
				},
				targetProjectId: { type: ["string", "null"] },
				parentSessionId: { type: ["string", "null"] },
			},
		},
	},
	{
		name: "message_project_lead",
		description:
			"Send a task or follow-up prompt to a project's lead session, creating or resuming the lead if needed.",
		inputSchema: {
			type: "object",
			required: ["projectId", "prompt"],
			properties: {
				projectId: { type: "string" },
				prompt: { type: "string" },
			},
		},
	},
	{
		name: "read_session",
		description:
			"Read any session's live status and most recent user and assistant messages from the local journal.",
		inputSchema: {
			type: "object",
			required: ["sessionId"],
			properties: {
				sessionId: { type: "string" },
				limit: { type: "integer", minimum: 1, maximum: 50, default: 12 },
			},
		},
	},
	{
		name: "propose_reorganization",
		description:
			"Save a reorganization plan and show it to the user as a card with Apply/Dismiss buttons. Does not apply the changes until the user confirms.",
		inputSchema: {
			type: "object",
			required: ["title", "summary", "operations"],
			properties: {
				title: { type: "string" },
				summary: { type: "string" },
				operations: {
					type: "array",
					minItems: 1,
					maxItems: 50,
					items: {
						type: "object",
						required: ["kind", "label"],
						properties: {
							kind: {
								type: "string",
								enum: [
									"create_project",
									"assign_lead",
									"move_sessions",
									"archive_sessions",
									"message_lead",
								],
							},
							label: { type: "string" },
							detail: { type: "string" },
							name: { type: "string" },
							path: { type: "string" },
							repositoryPaths: {
								type: "array",
								items: { type: "string" },
							},
							projectId: { type: "string" },
							agent: { type: "string" },
							title: { type: "string" },
							sessionIds: {
								type: "array",
								items: { type: "string" },
							},
							targetProjectId: { type: ["string", "null"] },
							parentSessionId: { type: ["string", "null"] },
							prompt: { type: "string" },
						},
					},
				},
			},
		},
	},
	{
		name: "apply_reorganization",
		description:
			"Apply a proposed reorganization plan after the user confirms it, recording an undoable change set.",
		inputSchema: {
			type: "object",
			required: ["planId"],
			properties: { planId: { type: "string" } },
		},
	},
	{
		name: "undo_reorganization",
		description:
			"Undo an applied reorganization plan, restoring previous session parents, relations, and projects when unchanged since.",
		inputSchema: {
			type: "object",
			required: ["planId"],
			properties: { planId: { type: "string" } },
		},
	},
] as const;

type JsonRpcRequest = {
	jsonrpc?: string;
	id?: number | string | null;
	method?: string;
	params?: { name?: string; arguments?: unknown };
};

export class CompanyDirectorMcpService {
	private readonly byToken = new Map<string, string>();
	private readonly bySession = new Map<string, string>();

	constructor(
		private readonly options: {
			ctx: HostServiceContext;
			baseUrl?: string;
		},
	) {}

	serverForSession(sessionId: string): AcpHttpMcpServer[] {
		const chat = this.options.ctx.runtime.chat?.();
		if (!chat) return [];
		const row = chat.db
			.select({
				sessionKind: chatSessionsLocal.sessionKind,
				relationType: chatSessionsLocal.relationType,
				closedByUser: chatSessionsLocal.closedByUser,
			})
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.get();
		if (
			row?.sessionKind !== "company_lead" ||
			row.relationType === "archive" ||
			row.closedByUser
		)
			return [];
		const baseUrl =
			this.options.baseUrl ??
			`http://127.0.0.1:${process.env.HOST_SERVICE_PORT ?? process.env.PORT ?? 4879}`;
		return [
			{
				type: "http",
				name: PARADEV_DIRECTOR_SERVER_NAME,
				url: `${baseUrl.replace(/\/$/, "")}${COMPANY_DIRECTOR_MCP_PATH}`,
				headers: [
					{
						name: "Authorization",
						value: `Bearer ${this.tokenFor(sessionId)}`,
					},
				],
			},
		];
	}

	async handleHttp(request: Request): Promise<Response> {
		if (request.method !== "POST") {
			return new Response(null, {
				status: 405,
				headers: { Allow: "POST" },
			});
		}
		const token = request.headers
			.get("authorization")
			?.match(/^Bearer\s+(.+)$/i)?.[1];
		const callerSessionId = token ? this.byToken.get(token) : undefined;
		if (!callerSessionId) {
			return Response.json(
				{
					jsonrpc: "2.0",
					id: null,
					error: { code: -32001, message: "Unauthorized" },
				},
				{ status: 401 },
			);
		}
		let body: JsonRpcRequest | JsonRpcRequest[];
		try {
			body = (await request.json()) as JsonRpcRequest | JsonRpcRequest[];
		} catch {
			return Response.json(
				{
					jsonrpc: "2.0",
					id: null,
					error: { code: -32700, message: "Parse error" },
				},
				{ status: 400 },
			);
		}
		const calls = Array.isArray(body) ? body : [body];
		const responses = await Promise.all(
			calls.map((call) => this.dispatch(callerSessionId, call)),
		);
		const answered = responses.filter((entry) => entry !== null);
		if (answered.length === 0) return new Response(null, { status: 202 });
		return Response.json(Array.isArray(body) ? answered : answered[0]);
	}

	private tokenFor(sessionId: string): string {
		const existing = this.bySession.get(sessionId);
		if (existing) return existing;
		const token = randomBytes(32).toString("hex");
		if (this.bySession.size >= MAX_TOKENS) {
			const oldestSession = this.bySession.keys().next().value;
			if (oldestSession) {
				const oldestToken = this.bySession.get(oldestSession);
				this.bySession.delete(oldestSession);
				if (oldestToken) this.byToken.delete(oldestToken);
			}
		}
		this.bySession.set(sessionId, token);
		this.byToken.set(token, sessionId);
		return token;
	}

	private async dispatch(callerSessionId: string, call: JsonRpcRequest) {
		if (!call || typeof call.method !== "string") return null;
		if (call.method.startsWith("notifications/")) return null;
		const id = call.id ?? null;
		try {
			const chat = requireChatRuntime(this.options.ctx);
			const caller = chat.db
				.select()
				.from(chatSessionsLocal)
				.where(
					and(
						eq(chatSessionsLocal.sessionId, callerSessionId),
						eq(chatSessionsLocal.sessionKind, "company_lead"),
						ne(chatSessionsLocal.relationType, "archive"),
					),
				)
				.get();
			if (!caller || caller.closedByUser) {
				throw new Error("This chat is not an active company director session");
			}
			let result: unknown;
			switch (call.method) {
				case "initialize":
					result = {
						protocolVersion: "2025-03-26",
						capabilities: { tools: { listChanged: false } },
						serverInfo: {
							name: PARADEV_DIRECTOR_SERVER_NAME,
							version: "1.0.0",
						},
					};
					break;
				case "ping":
					result = {};
					break;
				case "tools/list":
					result = { tools: TOOLS };
					break;
				case "tools/call": {
					const name = call.params?.name;
					const args = call.params?.arguments;
					if (name === "suggest_review_rules") {
						const data = proposeReviewRules(
							this.options.ctx,
							callerSessionId,
							args,
						);
						result = {
							content: [{ type: "text", text: JSON.stringify(data) }],
							structuredContent: data,
						};
						break;
					}
					if (name === "inspect_workflow") {
						const data = inspectWorkflow(this.options.ctx, args);
						result = {
							content: [{ type: "text", text: JSON.stringify(data) }],
							structuredContent: data,
						};
						break;
					}
					if (name === "coordinator_board" || name === "manage_goal") {
						const ctx = this.options.ctx;
						const data =
							name === "manage_goal"
								? changeGoal(ctx, goalInput.parse(args))
								: (() => {
										const { id } = z
											.object({ id: z.string().min(1).optional() })
											.parse(args ?? {});
										if (id)
											return {
												history: goalHistory(ctx, id).history.slice(0, 30),
											};
										return watchBoard(ctx);
									})();
						result = {
							content: [{ type: "text", text: JSON.stringify(data) }],
							structuredContent: data,
						};
						break;
					}
					const output =
						name === "list_company_overview"
							? getCompanyOverview(this.options.ctx)
							: name === "create_project"
								? createCompanyProject(
										this.options.ctx,
										createProjectInput.parse(args ?? {}),
									)
								: name === "assign_project_lead"
									? await assignCompanyProjectLead(
											this.options.ctx,
											assignLeadInput.parse(args ?? {}),
										)
									: name === "move_sessions"
										? await moveCompanySessions(
												this.options.ctx,
												moveSessionsInput.parse(args ?? {}),
											)
										: name === "message_project_lead"
											? await messageCompanyProjectLead(
													this.options.ctx,
													messageLeadInput.parse(args ?? {}),
												)
											: name === "read_session"
												? readCompanySession(
														this.options.ctx,
														readSessionInput.parse(args ?? {}),
													)
												: name === "propose_reorganization"
													? proposeDirectorPlan(
															this.options.ctx,
															proposeInput.parse(args ?? {}),
														)
													: name === "apply_reorganization"
														? await applyDirectorPlan(
																this.options.ctx,
																planInput.parse(args ?? {}).planId,
															)
														: name === "undo_reorganization"
															? undoDirectorPlan(
																	this.options.ctx,
																	planInput.parse(args ?? {}).planId,
																)
															: null;
					if (!output) throw new Error(`Unknown tool: ${name}`);
					result = {
						content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
						structuredContent: output,
					};
					break;
				}
				default:
					return {
						jsonrpc: "2.0",
						id,
						error: {
							code: -32601,
							message: `Method not found: ${call.method}`,
						},
					};
			}
			return { jsonrpc: "2.0", id, result };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (call.method === "tools/call") {
				return {
					jsonrpc: "2.0",
					id,
					result: { isError: true, content: [{ type: "text", text: message }] },
				};
			}
			return { jsonrpc: "2.0", id, error: { code: -32603, message } };
		}
	}
}
