import { z } from "zod";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { getSessionRules, upsertSessionRules } from "./rules-service";

export const sessionRulesRouter = router({
	get: queryProcedure
		.input(z.object({ projectId: z.string().min(1) }))
		.query(({ ctx, input }) => getSessionRules(ctx, input.projectId)),
	update: protectedProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				businessPrefix: z.string().trim().max(60).optional(),
				mapMarkdown: z.string().max(50_000).optional(),
				customInstructions: z.string().max(20_000).optional(),
				autoFixMode: z.enum(["off", "suggest", "auto_safe"]).optional(),
				auditIntervalMinutes: z.number().int().min(0).max(10_080).optional(),
			}),
		)
		.mutation(({ ctx, input }) => {
			const { projectId, ...patch } = input;
			return upsertSessionRules(ctx, projectId, patch);
		}),
});
