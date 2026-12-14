import { presetForAcpHarness } from "@superset/chat/core";
import { cursorSchema } from "@superset/chat/protocol";
import {
	canonicalizeSessionFamilies,
	chatJournal,
	chatSessionsLocal,
} from "@superset/chat-runtime";
import { computeOrgActivityBadge } from "@superset/shared/company-workspaces";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, like, ne } from "drizzle-orm";
import { z } from "zod";
import { resolveHostAgentConfig } from "../../../terminal-agents/agent-config";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { chatLaunchTarget, storedChatConfig } from "../agents/agents";
import { seedDefaultsIfEmpty } from "../settings/agent-configs";
import { seedWorkspaceAgentTrust } from "../workspace-creation/shared/seed-agent-trust";
import { importArchive } from "./import-archive";
import { moveSession } from "./move-session";
import {
	listRuns,
	listSessionsByProject,
	organizeSession,
} from "./organize-session";
import {
	conversationChat,
	createChatSessionInWorkspace,
	createChatSessionSchema,
	requireChatRuntime,
	requireChatSession,
	requireSessionWorkspace,
	restartStoppedChat,
} from "./session-service";
import { resolveSessionTitle } from "./session-title";
import { sessionsClientId } from "./utils/sessionsClientId";

const sessionInput = z.object({
	workspaceId: z.string().uuid(),
	sessionId: z.string().min(1),
});

export const sessionsRouter = router({
	importArchive,
	move: moveSession,
	organize: organizeSession,
	listByProject: listSessionsByProject,
	listRuns,
	closedMidTurn: queryProcedure.query(
		({ ctx }) => ctx.runtime.closedMidTurn?.list() ?? [],
	),
	activitySummary: queryProcedure.query(({ ctx }) => {
		const chat = requireChatRuntime(ctx);
		const rows = chat.db
			.select()
			.from(chatSessionsLocal)
			.where(ne(chatSessionsLocal.relationType, "archive"))
			.all();
		const byProject = new Map<string, typeof rows>();
		for (const row of rows) {
			const key = row.projectId ?? row.scopeId;
			const list = byProject.get(key) ?? [];
			list.push(row);
			byProject.set(key, list);
		}
		const active = [...byProject.values()].flatMap(
			(group) => canonicalizeSessionFamilies(group).rows,
		);
		const unreadCandidates = active.filter(
			(row) =>
				!row.closedByUser &&
				row.status === "idle" &&
				row.updatedAt > (row.lastReadAt ?? 0),
		);
		const repliedSessionIds = new Set<string>();
		if (unreadCandidates.length > 0) {
			const journalRows = chat.db
				.select({ sessionId: chatJournal.sessionId })
				.from(chatJournal)
				.where(
					and(
						inArray(
							chatJournal.sessionId,
							unreadCandidates.map((row) => row.sessionId),
						),
						like(chatJournal.eventJson, '%"agent_message"%'),
					),
				)
				.groupBy(chatJournal.sessionId)
				.all();
			for (const row of journalRows) repliedSessionIds.add(row.sessionId);
		}
		return computeOrgActivityBadge(
			active.map((row) => ({
				sessionId: row.sessionId,
				status:
					row.status === "dead" && !row.closedByUser
						? "needs_input"
						: row.closedByUser
							? "closed"
							: row.status,
				sessionKind: row.sessionKind,
				unreadCompleted: repliedSessionIds.has(row.sessionId),
			})),
		);
	}),
	markRead: protectedProcedure
		.input(sessionInput)
		.mutation(({ ctx, input }) => {
			const { chat } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			chat.db
				.update(chatSessionsLocal)
				.set({ lastReadAt: Date.now() })
				.where(eq(chatSessionsLocal.sessionId, input.sessionId))
				.run();
			return { ok: true };
		}),
	resumeClosedMidTurn: protectedProcedure.mutation(async ({ ctx }) => ({
		resumed: (await ctx.runtime.closedMidTurn?.resume()) ?? 0,
	})),
	keepClosedMidTurnPaused: protectedProcedure.mutation(({ ctx }) => {
		ctx.runtime.closedMidTurn?.keepPaused();
		return { ok: true };
	}),
	capabilities: protectedProcedure
		.input(z.object({ agent: z.string().min(1) }))
		.query(({ ctx, input }) => {
			seedDefaultsIfEmpty(ctx.db);
			const target = chatLaunchTarget(ctx.db, {
				workspaceId: "",
				agent: input.agent,
				prompt: "",
				surface: "chat",
			});
			return {
				supported:
					!!target && !!ctx.runtime.chat?.()?.live.supports(target.harness),
			};
		}),
	create: protectedProcedure
		.input(createChatSessionSchema)
		.mutation(({ ctx, input }) => createChatSessionInWorkspace(ctx, input)),
	list: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().uuid(),
				limit: z.number().int().positive().max(200).default(50),
			}),
		)
		.query(({ ctx, input }) => {
			requireSessionWorkspace(ctx, input.workspaceId);
			return requireChatRuntime(ctx)
				.commands.listSessions({
					scopeId: input.workspaceId,
					limit: input.limit,
				})
				.filter((session) => presetForAcpHarness(session.harness));
		}),
	get: protectedProcedure.input(sessionInput).query(({ ctx, input }) => {
		const { chat, ...result } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		return {
			...result,
			session: {
				...result.session,
				title: resolveSessionTitle(chat.db, result.session),
			},
		};
	}),
	read: protectedProcedure
		.input(
			sessionInput.extend({
				limit: z.number().int().positive().max(500).default(200),
				before: cursorSchema.optional(),
			}),
		)
		.query(({ ctx, input }) => {
			const { chat } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			return chat.commands.getItems({
				sessionId: input.sessionId,
				limit: input.limit,
				before: input.before,
			});
		}),
	send: protectedProcedure
		.input(
			sessionInput.extend({
				prompt: z.string().min(1),
				commandId: z.string().uuid().optional(),
			}),
		)
		.mutation(({ ctx, input }) => {
			const { chat, live } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			if (!live || chat.live.get(input.sessionId)?.state.status === "dead")
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"This chat session is stopped. Resume it before sending a prompt.",
				});
			const commandId = input.commandId ?? crypto.randomUUID();
			return chat.commands.prompt({
				commandId,
				sessionId: input.sessionId,
				clientId: sessionsClientId(commandId),
				content: [{ type: "text", text: input.prompt }],
			});
		}),
	transition: protectedProcedure
		.input(
			sessionInput.extend({
				agent: z.string().min(1),
				kind: z.enum(["provider_switch", "resume"]),
				notice: z.string().min(1),
				context: z.string().optional(),
				model: z.string().min(1).optional(),
				effort: z.string().min(1).optional(),
				mode: z.string().min(1).optional(),
				commandId: z.string().uuid().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { chat, session } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			const workspace = requireSessionWorkspace(ctx, input.workspaceId);
			seedDefaultsIfEmpty(ctx.db);
			const target = chatLaunchTarget(ctx.db, {
				workspaceId: input.workspaceId,
				agent: input.agent,
				prompt: "",
				surface: "chat",
				...(input.model ? { model: input.model } : {}),
			});
			if (!target)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Agent ${input.agent} cannot be used with ACP chat.`,
				});
			const config = target.agentConfigId
				? resolveHostAgentConfig(ctx.db, target.agentConfigId)
				: null;
			if (config) await seedWorkspaceAgentTrust(ctx.db, workspace, config);
			const result = await chat.commands.transitionSession({
				commandId: input.commandId ?? crypto.randomUUID(),
				scopeId: input.workspaceId,
				sessionId: session.sessionId,
				harness: target.harness,
				kind: input.kind,
				notice: input.notice,
				...(input.context ? { context: input.context } : {}),
				agentConfigId: target.agentConfigId ?? null,
				...(input.model ? { modelId: input.model } : {}),
				...(input.effort ? { effortId: input.effort } : {}),
				...(input.mode ? { modeId: input.mode } : {}),
				cwd: workspace.worktreePath,
			});
			return { kind: "chat" as const, ...result, label: target.label };
		}),
	close: protectedProcedure.input(sessionInput).mutation(({ ctx, input }) => {
		const { chat } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		return chat.commands.closeSession({
			sessionId: input.sessionId,
			userClosed: true,
		});
	}),
	resume: protectedProcedure
		.input(sessionInput.extend({ commandId: z.string().uuid().optional() }))
		.mutation(async ({ ctx, input }) => {
			const { chat, session: named } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			const presetId = presetForAcpHarness(named.harness);
			if (!presetId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "This provider does not support ACP chat.",
				});
			chat.sessions.markOpen(named.sessionId);
			const session = conversationChat(chat, named);
			if (session.sessionId !== named.sessionId)
				chat.sessions.markOpen(session.sessionId);
			const running = chat.live.get(session.sessionId);
			if (running && running.state.status !== "dead")
				return {
					kind: "chat" as const,
					sessionId: session.sessionId,
					terminalId: running.terminalId ?? session.sessionId,
					label: presetId,
				};
			if (!session.harnessSessionId)
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This chat has no saved provider session to resume.",
				});
			// Reopen on the agent config it ran under, so it keeps that account.
			// A config deleted or moved to another CLI since then falls back to
			// the default account, and the reply says so.
			const { stored, keeps: keepsConfig } = storedChatConfig(ctx.db, session);
			const restarted =
				!session.agentConfigId || keepsConfig
					? await restartStoppedChat(ctx, session)
					: null;
			if (restarted)
				return { kind: "chat" as const, ...restarted, label: presetId };
			const created = await createChatSessionInWorkspace(
				ctx,
				{
					workspaceId: input.workspaceId,
					agent: keepsConfig && stored ? stored.id : presetId,
					resumeSessionId: session.harnessSessionId,
					commandId: input.commandId,
				},
				{ withoutAgentConfig: !keepsConfig },
			);
			if (!session.agentConfigId || keepsConfig) return created;
			return {
				...created,
				notice: stored
					? `Agent "${stored.label}" no longer runs this chat's CLI, so the chat resumed on the default ${presetId} account.`
					: `The agent this chat ran under was deleted, so the chat resumed on the default ${presetId} account.`,
			};
		}),
});
