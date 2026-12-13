import { sessionProjects } from "@superset/chat-runtime";
import { inferProjectAppearance } from "@superset/shared/project-appearance";
import { TRPCError } from "@trpc/server";
import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
	createCallerFactory,
	protectedProcedure,
	queryProcedure,
	router,
} from "../../index";
import {
	createChatSessionInWorkspace,
	requireChatRuntime,
} from "../sessions/session-service";
import { seedDefaultsIfEmpty } from "../settings/agent-configs";
import { workspacesRouter } from "../workspaces/workspaces";
import { findRepoIconDataUrl } from "./repo-icon";

const createWorkspaceCaller = createCallerFactory(workspacesRouter);

const repositoryPathsInput = z.array(z.string().min(1));

export const sessionProjectsRouter = router({
	create: protectedProcedure
		.input(
			z.object({
				name: z.string().min(1),
				path: z.string().min(1),
				repositoryPaths: repositoryPathsInput.default([]),
			}),
		)
		.mutation(({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const existing = chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.path, input.path))
				.get();
			if (existing) return existing;
			const now = Date.now();
			const inferred = inferProjectAppearance(
				input.name,
				input.repositoryPaths,
			);
			const row = {
				id: crypto.randomUUID(),
				name: input.name,
				path: input.path,
				repositoryPaths: input.repositoryPaths,
				icon: inferred.icon,
				iconUrl: findRepoIconDataUrl([input.path, ...input.repositoryPaths]),
				color: inferred.color,
				createdAt: now,
				updatedAt: now,
			};
			chat.db.insert(sessionProjects).values(row).run();
			return row;
		}),
	list: queryProcedure.query(({ ctx }) => {
		const chat = requireChatRuntime(ctx);
		const unstyled = chat.db
			.select()
			.from(sessionProjects)
			.where(isNull(sessionProjects.color))
			.all();
		for (const project of unstyled) {
			const inferred = inferProjectAppearance(
				project.name,
				project.repositoryPaths,
			);
			const iconUrl =
				project.iconUrl ??
				findRepoIconDataUrl([project.path, ...project.repositoryPaths]);
			chat.db
				.update(sessionProjects)
				.set({ icon: inferred.icon, color: inferred.color, iconUrl })
				.where(eq(sessionProjects.id, project.id))
				.run();
		}
		return chat.db.select().from(sessionProjects).all();
	}),
	setRepositories: protectedProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				repositoryPaths: repositoryPathsInput,
			}),
		)
		.mutation(({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const project = chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.id, input.projectId))
				.get();
			const iconUrl =
				project && !project.iconUrl
					? findRepoIconDataUrl([project.path, ...input.repositoryPaths])
					: undefined;
			const result = chat.db
				.update(sessionProjects)
				.set({
					repositoryPaths: input.repositoryPaths,
					...(iconUrl ? { iconUrl } : {}),
					updatedAt: Date.now(),
				})
				.where(eq(sessionProjects.id, input.projectId))
				.run();
			return { updated: result.changes > 0 };
		}),
	updateAppearance: protectedProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				name: z.string().trim().min(1).optional(),
				icon: z.string().trim().min(1).nullable().optional(),
				iconUrl: z.string().max(250_000).nullable().optional(),
				color: z
					.string()
					.regex(/^#[0-9a-fA-F]{6}$/)
					.nullable()
					.optional(),
			}),
		)
		.mutation(({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const updates: Partial<typeof sessionProjects.$inferInsert> = {
				updatedAt: Date.now(),
			};
			if (input.name !== undefined) updates.name = input.name;
			if (input.icon !== undefined) updates.icon = input.icon;
			if (input.iconUrl !== undefined) updates.iconUrl = input.iconUrl;
			if (input.color !== undefined) updates.color = input.color;
			const result = chat.db
				.update(sessionProjects)
				.set(updates)
				.where(eq(sessionProjects.id, input.projectId))
				.run();
			return { updated: result.changes > 0 };
		}),
	createLead: protectedProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				agent: z.string().min(1).optional(),
				title: z.string().trim().min(1).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const project = chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.id, input.projectId))
				.get();
			if (!project)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Session project not found",
				});
			if (project.leadSessionId) {
				const existing = chat.commands.getSession({
					sessionId: project.leadSessionId,
				}).session;
				if (existing?.sessionKind === "project_lead") {
					return {
						workspaceId: existing.scopeId,
						sessionId: existing.sessionId,
						created: false,
					};
				}
			}
			const agent =
				input.agent ?? seedDefaultsIfEmpty(ctx.db)[0]?.id ?? "claude";
			const createdWorkspace = await createWorkspaceCaller(ctx).createSession({
				name: `lead-${project.name}`,
			});
			const workspaceId = createdWorkspace.workspace.id;
			const created = await createChatSessionInWorkspace(ctx, {
				workspaceId,
				agent,
				projectId: project.id,
				repositoryPaths: project.repositoryPaths,
				sessionKind: "project_lead",
				title: input.title ?? `Project lead — ${project.name}`,
			});
			chat.db
				.update(sessionProjects)
				.set({ leadSessionId: created.sessionId, updatedAt: Date.now() })
				.where(eq(sessionProjects.id, input.projectId))
				.run();
			return { workspaceId, sessionId: created.sessionId, created: true };
		}),
	setLead: protectedProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				leadSessionId: z.string().min(1).nullable(),
			}),
		)
		.mutation(({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const project = chat.db
				.select()
				.from(sessionProjects)
				.where(eq(sessionProjects.id, input.projectId))
				.get();
			if (!project)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Session project not found",
				});
			if (input.leadSessionId) {
				const session = chat.commands.getSession({
					sessionId: input.leadSessionId,
				}).session;
				if (!session)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Lead session not found",
					});
				if (session.sessionKind !== "project_lead") {
					throw new TRPCError({
						code: "BAD_REQUEST",
						message:
							"An existing chat cannot be turned into a project lead. Create a dedicated lead session instead.",
					});
				}
				if (session.projectId !== input.projectId) {
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "The lead session belongs to another project.",
					});
				}
			}
			chat.db
				.update(sessionProjects)
				.set({ leadSessionId: input.leadSessionId, updatedAt: Date.now() })
				.where(eq(sessionProjects.id, input.projectId))
				.run();
			return { projectId: input.projectId, leadSessionId: input.leadSessionId };
		}),
});
