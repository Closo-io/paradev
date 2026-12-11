import {
	durableEventSchema,
	sessionHierarchySchema,
} from "@superset/chat/protocol";
import { z } from "zod";
import { protectedProcedure } from "../../index";
import { requireChatRuntime, requireSessionWorkspace } from "./session-service";

export const importArchiveSchema = z.object({
	workspaceId: z.string().uuid(),
	sessionId: z.string().min(1),
	harness: z.string().min(1),
	harnessSessionId: z.string().min(1).optional(),
	title: z.string().min(1).optional(),
	hierarchy: sessionHierarchySchema,
	projectId: z.string().min(1).nullable().optional(),
	repositoryPaths: z.array(z.string().min(1)).optional(),
	updatedAt: z.number().int().optional(),
	replace: z.boolean().optional(),
	events: z.array(
		z.object({
			seq: z.number().int().positive(),
			event: durableEventSchema,
		}),
	),
});

export const importArchive = protectedProcedure
	.input(importArchiveSchema)
	.mutation(({ ctx, input }) => {
		requireSessionWorkspace(ctx, input.workspaceId);
		const chat = requireChatRuntime(ctx);
		const lastSeq = input.events.at(-1)?.seq ?? 0;
		const imported = chat.journal.importSession({
			session: {
				sessionId: input.sessionId,
				scopeId: input.workspaceId,
				harness: input.harness,
				harnessSessionId: input.harnessSessionId ?? null,
				status: "idle",
				title: input.title ?? null,
				hierarchy: input.hierarchy,
				projectId: input.projectId,
				repositoryPaths: input.repositoryPaths,
				updatedAt: input.updatedAt,
				lastSeq,
			},
			events: input.events,
			replace: input.replace,
		});
		return { sessionId: input.sessionId, imported };
	});
