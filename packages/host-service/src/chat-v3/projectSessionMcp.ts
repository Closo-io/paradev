import { randomBytes } from "node:crypto";
import {
	type AcpHttpMcpServer,
	type ChatRuntime,
	canonicalizeSessionFamilies,
	chatJournal,
	chatSessionsLocal,
	computeHasUserMessagesForStubCandidates,
	PARADEV_SESSIONS_SERVER_NAME,
	sessionProjects,
} from "@superset/chat-runtime";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { createCallerFactory } from "../trpc/index";
import {
	myRequests,
	submitRequest,
} from "../trpc/router/company-director/watch";
import {
	applySessionFixes,
	runSessionAudit,
	undoSessionChangeItem,
	undoSessionChangeSet,
} from "../trpc/router/session-hygiene/hygiene-service";
import {
	getSessionRules,
	upsertSessionRules,
} from "../trpc/router/session-hygiene/rules-service";
import { sessionActivity } from "../trpc/router/sessions/session-activity";
import {
	createChatSessionInWorkspace,
	requireChatRuntime,
	restartStoppedChat,
} from "../trpc/router/sessions/session-service";
import { resolveSessionTitle } from "../trpc/router/sessions/session-title";
import { workspacesRouter } from "../trpc/router/workspaces/workspaces";
import type { HostServiceContext } from "../types";

const createWorkspaceCaller = createCallerFactory(workspacesRouter);

export const PROJECT_SESSIONS_MCP_PATH = "/mcp/project-sessions";
const MAX_TOKENS = 256;
const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 500;
const MAX_MESSAGE_CHARS = 4000;

type SessionContext = HostServiceContext;
type SessionRow = typeof chatSessionsLocal.$inferSelect;

const listInputSchema = z.object({
	status: z.enum(["all", "open", "closed", "archived", "live"]).default("all"),
	includeRuns: z.boolean().default(true),
	parentSessionId: z.string().min(1).nullable().optional(),
	limit: z
		.number()
		.int()
		.positive()
		.max(MAX_LIST_LIMIT)
		.default(DEFAULT_LIST_LIMIT),
	offset: z.number().int().nonnegative().default(0),
});

const organizeOperationSchema = z
	.object({
		sessionId: z.string().min(1),
		parentSessionId: z.string().min(1).nullable().optional(),
		title: z.string().trim().min(1).nullable().optional(),
		archived: z.boolean().optional(),
	})
	.refine(
		(op) =>
			op.parentSessionId !== undefined ||
			op.title !== undefined ||
			op.archived !== undefined,
		{
			message: "Each operation must change parentSessionId, title, or archived",
		},
	);

const organizeInputSchema = z.object({
	operations: z.array(organizeOperationSchema).min(1).max(50),
});

const delegateInputSchema = z.object({
	title: z.string().trim().min(1),
	prompt: z.string().trim().min(1),
	parentSessionId: z.string().min(1).optional(),
	workspaceId: z.string().uuid().optional(),
	agent: z.string().min(1).optional(),
	model: z.string().min(1).optional(),
	effort: z.string().min(1).optional(),
	mode: z.string().min(1).optional(),
	newWorkspace: z.boolean().default(false),
});

const sendInputSchema = z.object({
	sessionId: z.string().min(1),
	prompt: z.string().trim().min(1),
});

const readInputSchema = z.object({
	sessionId: z.string().min(1),
	limit: z.number().int().positive().max(50).default(12),
});

function projectRows(chat: ChatRuntime, projectId: string): SessionRow[] {
	return chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.projectId, projectId))
		.all();
}

function visibleProjectRows(
	chat: ChatRuntime,
	projectId: string,
	leadSessionId: string | null,
): SessionRow[] {
	const rows = projectRows(chat, projectId);
	return canonicalizeSessionFamilies(rows, { leadSessionId, allRows: rows })
		.rows;
}

function isDescendant(
	byId: ReadonlyMap<string, SessionRow>,
	sessionId: string,
	candidateParentId: string,
): boolean {
	const visited = new Set<string>([sessionId]);
	let current = byId.get(candidateParentId);
	while (current) {
		if (visited.has(current.sessionId)) return true;
		visited.add(current.sessionId);
		current = current.parentSessionId
			? byId.get(current.parentSessionId)
			: undefined;
	}
	return false;
}

export function listProjectSessions(
	chat: ChatRuntime,
	projectId: string,
	rawInput: unknown,
) {
	const input = listInputSchema.parse(rawInput ?? {});
	const project = chat.db
		.select()
		.from(sessionProjects)
		.where(eq(sessionProjects.id, projectId))
		.get();
	if (!project) throw new Error(`Session project ${projectId} not found`);
	const rows = visibleProjectRows(
		chat,
		projectId,
		project.leadSessionId,
	).filter((row) => input.includeRuns || row.sessionKind !== "agent_run");
	const byId = new Map(rows.map((row) => [row.sessionId, row]));
	const children = new Map<string | null, SessionRow[]>();
	for (const row of rows) {
		const parentId =
			row.parentSessionId && byId.has(row.parentSessionId)
				? row.parentSessionId
				: null;
		const list = children.get(parentId) ?? [];
		list.push(row);
		children.set(parentId, list);
	}
	for (const list of children.values()) {
		list.sort(
			(a, b) =>
				a.updatedAt - b.updatedAt || a.sessionId.localeCompare(b.sessionId),
		);
	}
	const ordered: Array<{ row: SessionRow; depth: number }> = [];
	const seen = new Set<string>();
	const walk = (parentId: string | null, depth: number) => {
		for (const row of children.get(parentId) ?? []) {
			if (seen.has(row.sessionId)) continue;
			seen.add(row.sessionId);
			ordered.push({ row, depth });
			walk(row.sessionId, depth + 1);
		}
	};
	walk(null, 0);
	for (const row of rows) {
		if (!seen.has(row.sessionId)) ordered.push({ row, depth: 0 });
	}

	const filtered = ordered.filter(({ row }) => {
		const live = chat.live.get(row.sessionId);
		const isLive = live !== null && live.state.status !== "dead";
		if (input.status === "live" && !isLive) return false;
		if (input.status === "closed" && !row.closedByUser) return false;
		if (input.status === "open" && row.closedByUser) return false;
		if (
			input.status === "archived" &&
			row.relationType !== "archive" &&
			!row.closedByUser
		)
			return false;
		if (input.parentSessionId !== undefined) {
			const parentId =
				row.parentSessionId && byId.has(row.parentSessionId)
					? row.parentSessionId
					: null;
			if (parentId !== input.parentSessionId) return false;
		}
		return true;
	});
	const page = filtered.slice(input.offset, input.offset + input.limit);
	const nextOffset =
		input.offset + page.length < filtered.length
			? input.offset + page.length
			: null;
	const userMessageFlags = computeHasUserMessagesForStubCandidates(
		chat.db,
		page.map((entry) => entry.row),
	);
	return {
		projectId,
		projectName: project.name,
		leadSessionId: project.leadSessionId,
		total: filtered.length,
		nextOffset,
		sessions: page.map(({ row, depth }, index) => {
			const live = chat.live.get(row.sessionId);
			return {
				sessionId: row.sessionId,
				workspaceId: row.scopeId,
				title: resolveSessionTitle(chat.db, row),
				status: sessionActivity(chat, row).status,
				live: live !== null && live.state.status !== "dead",
				sessionKind: row.sessionKind,
				relationType: row.relationType,
				parentSessionId: row.parentSessionId,
				depth,
				hasChildren: (children.get(row.sessionId)?.length ?? 0) > 0,
				harness: row.harness,
				updatedAt: row.updatedAt,
				closedByUser: row.closedByUser,
				hasUserMessages: userMessageFlags[index] ?? false,
			};
		}),
	};
}

export async function organizeProjectSessions(
	chat: ChatRuntime,
	projectId: string,
	rawInput: unknown,
) {
	const input = organizeInputSchema.parse(rawInput);
	const rows = projectRows(chat, projectId);
	const byId = new Map(rows.map((row) => [row.sessionId, row]));
	for (const op of input.operations) {
		const target = byId.get(op.sessionId);
		if (!target)
			throw new Error(
				`Session ${op.sessionId} does not belong to this project`,
			);
		if (op.parentSessionId) {
			if (target.sessionKind === "project_lead") {
				throw new Error(
					"A project lead cannot be nested under another session",
				);
			}
			const parent = byId.get(op.parentSessionId);
			if (!parent)
				throw new Error(
					`Parent session ${op.parentSessionId} does not belong to this project`,
				);
			if (
				op.parentSessionId === op.sessionId ||
				isDescendant(byId, op.sessionId, op.parentSessionId)
			) {
				throw new Error(
					`Moving ${op.sessionId} under ${op.parentSessionId} would create a cycle`,
				);
			}
		}
	}
	const updated: string[] = [];
	for (const op of input.operations) {
		const target = byId.get(op.sessionId);
		if (!target) continue;
		if (op.archived === true && chat.live.get(op.sessionId) !== null) {
			await chat.commands.closeSession({
				sessionId: op.sessionId,
				userClosed: true,
			});
		}
		const set: Partial<typeof chatSessionsLocal.$inferInsert> = {
			updatedAt: Date.now(),
		};
		if (op.parentSessionId !== undefined) {
			set.parentSessionId = op.parentSessionId;
			if (op.archived !== true) {
				set.relationType = op.parentSessionId ? "subagent" : "root";
			}
		}
		if (op.archived === true) {
			set.relationType = "archive";
			set.parentSessionId = null;
		} else if (op.archived === false && target.relationType === "archive") {
			set.relationType =
				(op.parentSessionId ?? target.parentSessionId) ? "subagent" : "root";
		}
		if (op.title !== undefined) {
			set.title = op.title;
			set.customTitle = op.title;
		}
		chat.db
			.update(chatSessionsLocal)
			.set(set)
			.where(eq(chatSessionsLocal.sessionId, op.sessionId))
			.run();
		if (op.title !== undefined) {
			chat.journal.forget(op.sessionId);
			if (op.title !== null) {
				chat.journal.append(op.sessionId, {
					type: "session",
					session: {
						status: target.status,
						harness: target.harness,
						title: op.title,
						...(target.harnessSessionId
							? { harnessSessionId: target.harnessSessionId }
							: {}),
					},
				});
			}
		}
		updated.push(op.sessionId);
	}
	return { updated, count: updated.length };
}

export function readProjectSession(
	chat: ChatRuntime,
	projectId: string,
	rawInput: unknown,
) {
	const input = readInputSchema.parse(rawInput);
	const row = projectRows(chat, projectId).find(
		(entry) => entry.sessionId === input.sessionId,
	);
	if (!row)
		throw new Error(
			`Session ${input.sessionId} does not belong to this project`,
		);
	const live = chat.live.get(row.sessionId);
	const journalRows = chat.db
		.select({
			seq: chatJournal.seq,
			ts: chatJournal.ts,
			eventJson: chatJournal.eventJson,
		})
		.from(chatJournal)
		.where(
			and(
				eq(chatJournal.sessionId, row.sessionId),
				eq(chatJournal.epoch, row.epoch),
			),
		)
		.orderBy(sql`${chatJournal.seq} DESC`)
		.limit(input.limit * 3)
		.all();
	const messages: Array<{
		seq: number;
		ts: number;
		role: "user" | "assistant";
		text: string;
	}> = [];
	let lastError: string | null = null;
	for (const entry of journalRows) {
		if (messages.length >= input.limit && lastError) break;
		try {
			const event = JSON.parse(entry.eventJson) as {
				type?: string;
				item?: {
					kind?: string;
					text?: string;
					content?: Array<{ type?: string; text?: string; hidden?: boolean }>;
				};
				turn?: { error?: { message?: string } | null };
			};
			if (event.type === "turn" && event.turn?.error?.message) {
				lastError = event.turn.error.message;
				continue;
			}
			const text =
				typeof event.item?.text === "string"
					? event.item.text
					: (event.item?.content
							?.filter((part) => part.type === "text" && !part.hidden)
							.map((part) => part.text ?? "")
							.join("\n") ?? "");
			if (
				event.type === "item" &&
				(event.item?.kind === "user_message" ||
					event.item?.kind === "agent_message") &&
				text.trim()
			) {
				if (messages.length < input.limit) {
					messages.push({
						seq: entry.seq,
						ts: entry.ts,
						role: event.item.kind === "user_message" ? "user" : "assistant",
						text: text.slice(0, MAX_MESSAGE_CHARS),
					});
				}
			}
		} catch {}
	}
	messages.reverse();
	return {
		sessionId: row.sessionId,
		workspaceId: row.scopeId,
		title: resolveSessionTitle(chat.db, row),
		status: sessionActivity(chat, row).status,
		live: live !== null && live.state.status !== "dead",
		harness: row.harness,
		harnessSessionId: row.harnessSessionId,
		updatedAt: row.updatedAt,
		lastError,
		messages,
	};
}

export async function sendProjectSessionMessage(
	ctx: SessionContext,
	projectId: string,
	rawInput: unknown,
) {
	const input = sendInputSchema.parse(rawInput);
	const chat = requireChatRuntime(ctx);
	const target = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, input.sessionId))
		.get();
	if (!target || target.projectId !== projectId) {
		throw new Error(
			`Session ${input.sessionId} does not belong to this project`,
		);
	}
	const live = chat.live.get(input.sessionId);
	if (!live || live.state.status === "dead") {
		const restarted = await restartStoppedChat(ctx, target);
		if (!restarted) {
			throw new Error(
				`Session ${input.sessionId} has no saved history to resume; delegate a new task instead`,
			);
		}
	}
	const result = chat.commands.prompt({
		commandId: crypto.randomUUID(),
		sessionId: input.sessionId,
		clientId: crypto.randomUUID(),
		content: [{ type: "text", text: input.prompt }],
	});
	return {
		sessionId: input.sessionId,
		itemId: result.itemId,
		queued: result.queued,
	};
}

export async function delegateProjectTask(
	ctx: SessionContext,
	projectId: string,
	callerSessionId: string,
	rawInput: unknown,
) {
	const input = delegateInputSchema.parse(rawInput);
	const chat = requireChatRuntime(ctx);
	const caller = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, callerSessionId))
		.get();
	if (!caller || caller.projectId !== projectId) {
		throw new Error("Caller session does not belong to this project");
	}
	const parentId = input.parentSessionId ?? callerSessionId;
	const parent = chat.db
		.select()
		.from(chatSessionsLocal)
		.where(eq(chatSessionsLocal.sessionId, parentId))
		.get();
	if (!parent || parent.projectId !== projectId) {
		throw new Error(
			`Parent session ${parentId} does not belong to this project`,
		);
	}
	let workspaceId = input.workspaceId ?? parent.scopeId;
	if (input.newWorkspace) {
		const createdWorkspace = await createWorkspaceCaller(ctx).createSession({
			name: input.title.slice(0, 60),
		});
		workspaceId = createdWorkspace.workspace.id;
	}
	const agent = input.agent ?? caller.harness ?? "kimi";
	const created = await createChatSessionInWorkspace(ctx, {
		workspaceId,
		agent,
		prompt: input.prompt,
		...(input.model ? { model: input.model } : {}),
		...(input.effort ? { effort: input.effort } : {}),
		...(input.mode ? { mode: input.mode } : {}),
		projectId,
		title: input.title,
		hierarchy: {
			parentSessionId: parent.sessionId,
			relationType: "subagent",
			source: "paradev-mcp",
		},
	});
	return {
		sessionId: created.sessionId,
		workspaceId,
		title: input.title,
	};
}

const REQUEST_TOOLS = [
	{
		name: "request_coordinator",
		description:
			"Ask the company Coordinator to take on a long-term, cross-project or high-level task, such as a global session reorganization. State the outcome, constraints and evidence. This queues a proposal only, never starts agents or grants approval. Do not include secrets.",
		inputSchema: {
			type: "object",
			required: ["title", "outcome"],
			properties: {
				title: { type: "string", maxLength: 200 },
				outcome: { type: "string", maxLength: 1200 },
			},
			additionalProperties: false,
		},
	},
	{
		name: "my_coordinator_requests",
		description:
			"Check decisions and replies for this chat's own requests. Use before resubmitting.",
		inputSchema: {
			type: "object",
			properties: { id: { type: "string" } },
			additionalProperties: false,
		},
	},
] as const;
const TOOLS = [
	{
		name: "list_project_sessions",
		description:
			"List the full tree of chat sessions in this session's project across all workspaces, with live status, hierarchy, pagination and filters.",
		inputSchema: {
			type: "object",
			properties: {
				status: {
					type: "string",
					enum: ["all", "open", "closed", "archived", "live"],
					default: "all",
				},
				includeRuns: { type: "boolean", default: true },
				parentSessionId: {
					type: ["string", "null"],
					description:
						"Filter to direct children of this session, or null for roots.",
				},
				limit: {
					type: "integer",
					minimum: 1,
					maximum: MAX_LIST_LIMIT,
					default: DEFAULT_LIST_LIMIT,
				},
				offset: { type: "integer", minimum: 0, default: 0 },
			},
		},
	},
	{
		name: "organize_project_sessions",
		description:
			"Bulk move sessions under a parent (or null for root), rename them, or archive/unarchive them. Rejects cycles and cross-project moves.",
		inputSchema: {
			type: "object",
			required: ["operations"],
			properties: {
				operations: {
					type: "array",
					minItems: 1,
					maxItems: 50,
					items: {
						type: "object",
						required: ["sessionId"],
						properties: {
							sessionId: { type: "string" },
							parentSessionId: { type: ["string", "null"] },
							title: { type: ["string", "null"] },
							archived: { type: "boolean" },
						},
					},
				},
			},
		},
	},
	{
		name: "delegate_task",
		description:
			"Create a new chat session in this project (by default a child of the calling lead) and start it with a task prompt.",
		inputSchema: {
			type: "object",
			required: ["title", "prompt"],
			properties: {
				title: { type: "string" },
				prompt: { type: "string" },
				parentSessionId: { type: "string" },
				workspaceId: { type: "string" },
				agent: {
					type: "string",
					description: "Agent preset id, e.g. kimi or codex.",
				},
				model: { type: "string" },
				effort: { type: "string" },
				mode: { type: "string" },
				newWorkspace: { type: "boolean", default: false },
			},
		},
	},
	{
		name: "send_session_message",
		description:
			"Send a follow-up prompt to an existing session in this project. Restarts the session's agent first if it is stopped.",
		inputSchema: {
			type: "object",
			required: ["sessionId", "prompt"],
			properties: {
				sessionId: { type: "string" },
				prompt: { type: "string" },
			},
		},
	},
	{
		name: "read_session",
		description:
			"Read a project's session status and its most recent user and assistant messages from the local journal.",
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
		name: "get_session_rules",
		description:
			"Read this project's session naming rules, top-level session map, auto-fix mode, and audit interval.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "update_session_rules",
		description:
			"Save owner refinements to this project's session rules (business prefix, top-level map markdown, custom instructions, auto-fix mode, audit interval).",
		inputSchema: {
			type: "object",
			properties: {
				businessPrefix: { type: "string" },
				mapMarkdown: { type: "string" },
				customInstructions: { type: "string" },
				autoFixMode: {
					type: "string",
					enum: ["off", "suggest", "auto_safe"],
				},
				auditIntervalMinutes: { type: "integer", minimum: 0, maximum: 10080 },
			},
		},
	},
	{
		name: "audit_session_structure",
		description:
			"Run the deterministic (0-token) session hygiene audit: untitled/raw/long titles, misplaced roots, orphans, excessive depth, and empty stubs.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "apply_session_fixes",
		description:
			"Apply session hygiene fixes transactionally and record an undoable change set. Defaults to all 'safe' audit proposals when none are passed.",
		inputSchema: {
			type: "object",
			properties: {
				proposals: {
					type: "array",
					maxItems: 50,
					items: {
						type: "object",
						required: ["sessionId", "action", "reason", "risk"],
						properties: {
							sessionId: { type: "string" },
							action: {
								type: "string",
								enum: ["rename", "reparent", "archive"],
							},
							currentTitle: { type: ["string", "null"] },
							suggestedTitle: { type: "string" },
							currentParentId: { type: ["string", "null"] },
							suggestedParentId: { type: ["string", "null"] },
							reason: { type: "string" },
							reasonCode: { type: "string" },
							reasonParams: { type: "object" },
							confidence: { type: "number" },
							risk: { type: "string", enum: ["safe", "needs_approval"] },
						},
					},
				},
				summary: { type: "string" },
			},
		},
	},
	{
		name: "undo_session_change",
		description:
			"Undo one session change item (changeItemId) or a whole change set (changeSetId). Refuses to overwrite newer manual edits.",
		inputSchema: {
			type: "object",
			properties: {
				changeItemId: { type: "string" },
				changeSetId: { type: "string" },
			},
		},
	},
] as const;

type JsonRpcRequest = {
	jsonrpc?: string;
	id?: number | string | null;
	method?: string;
	params?: { name?: string; arguments?: unknown };
};

export class ProjectSessionMcpService {
	private readonly byToken = new Map<string, string>();
	private readonly bySession = new Map<string, string>();

	constructor(
		private readonly options: {
			ctx: SessionContext;
			baseUrl?: string;
		},
	) {}

	serverForSession(sessionId: string): AcpHttpMcpServer[] {
		const chat = this.options.ctx.runtime.chat?.();
		if (!chat) return [];
		const row = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.get();
		if (
			!row ||
			row.sessionKind === "company_lead" ||
			row.closedByUser ||
			row.relationType === "archive"
		)
			return [];
		const baseUrl =
			this.options.baseUrl ??
			`http://127.0.0.1:${process.env.HOST_SERVICE_PORT ?? process.env.PORT ?? 4879}`;
		return [
			{
				type: "http",
				name: PARADEV_SESSIONS_SERVER_NAME,
				url: `${baseUrl.replace(/\/$/, "")}${PROJECT_SESSIONS_MCP_PATH}`,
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
				.where(eq(chatSessionsLocal.sessionId, callerSessionId))
				.get();
			if (
				!caller ||
				caller.closedByUser ||
				caller.relationType === "archive" ||
				caller.sessionKind === "company_lead"
			)
				throw new Error("Inactive requesting session");
			const projectId = caller.projectId;
			let result: unknown;
			switch (call.method) {
				case "initialize":
					result = {
						protocolVersion: "2025-03-26",
						capabilities: { tools: { listChanged: false } },
						serverInfo: {
							name: PARADEV_SESSIONS_SERVER_NAME,
							version: "1.0.0",
						},
					};
					break;
				case "ping":
					result = {};
					break;
				case "tools/list":
					result = {
						tools: projectId ? [...TOOLS, ...REQUEST_TOOLS] : REQUEST_TOOLS,
					};
					break;
				case "tools/call": {
					const name = call.params?.name;
					const args = call.params?.arguments;
					if (
						name === "request_coordinator" ||
						name === "my_coordinator_requests"
					) {
						const data =
							name === "request_coordinator"
								? submitRequest(this.options.ctx, callerSessionId, args)
								: myRequests(this.options.ctx, callerSessionId, args);
						result = {
							content: [{ type: "text", text: JSON.stringify(data) }],
							structuredContent: data,
						};
						break;
					}
					if (!projectId)
						throw new Error("This chat does not belong to a session project");
					const output =
						name === "list_project_sessions"
							? listProjectSessions(chat, projectId, args)
							: name === "organize_project_sessions"
								? await organizeProjectSessions(chat, projectId, args)
								: name === "delegate_task"
									? await delegateProjectTask(
											this.options.ctx,
											projectId,
											callerSessionId,
											args,
										)
									: name === "send_session_message"
										? await sendProjectSessionMessage(
												this.options.ctx,
												projectId,
												args,
											)
										: name === "read_session"
											? readProjectSession(chat, projectId, args)
											: name === "get_session_rules"
												? getSessionRules(this.options.ctx, projectId)
												: name === "update_session_rules"
													? upsertSessionRules(
															this.options.ctx,
															projectId,
															(args ?? {}) as Record<string, never>,
														)
													: name === "audit_session_structure"
														? runSessionAudit(this.options.ctx, projectId)
														: name === "apply_session_fixes"
															? await applySessionFixes(this.options.ctx, {
																	projectId,
																	proposals:
																		(
																			args as
																				| { proposals?: never[] }
																				| undefined
																		)?.proposals ??
																		runSessionAudit(
																			this.options.ctx,
																			projectId,
																		).filter(
																			(proposal) => proposal.risk === "safe",
																		),
																	actor: "lead",
																	...((args as { summary?: string } | undefined)
																		?.summary
																		? {
																				summary: (args as { summary?: string })
																					.summary,
																			}
																		: {}),
																})
															: name === "undo_session_change"
																? (() => {
																		const input = (args ?? {}) as {
																			changeItemId?: string;
																			changeSetId?: string;
																		};
																		if (input.changeItemId)
																			return undoSessionChangeItem(
																				this.options.ctx,
																				input.changeItemId,
																			);
																		if (input.changeSetId)
																			return undoSessionChangeSet(
																				this.options.ctx,
																				input.changeSetId,
																			);
																		throw new Error(
																			"Pass changeItemId or changeSetId",
																		);
																	})()
																: null;
					if (!output) throw new Error(`Unknown tool: ${name}`);
					result = {
						content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
						// MCP structuredContent must be an object, even for an empty audit.
						structuredContent: Array.isArray(output)
							? { proposals: output }
							: output,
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
