import { z } from "zod";
import { protectedProcedure, queryProcedure, router } from "../../index";
import {
	applySessionFixes,
	getSessionChangeSet,
	listSessionChanges,
	runSessionAudit,
	SESSION_FIX_LIMIT,
	undoSessionChangeItem,
	undoSessionChangeSet,
} from "./hygiene-service";

const proposalSchema = z.object({
	sessionId: z.string().min(1),
	action: z.enum(["rename", "reparent", "archive"]),
	currentTitle: z.string().nullable(),
	suggestedTitle: z.string().trim().min(1).max(120).optional(),
	currentParentId: z.string().min(1).nullable().optional(),
	suggestedParentId: z.string().min(1).nullable().optional(),
	reason: z.string().min(1),
	reasonCode: z
		.enum([
			"archive_empty_stub",
			"reparent_orphan",
			"lift_depth",
			"reparent_map_repo",
			"reparent_map_keyword",
			"rename_placeholder",
			"rename_untitled",
			"shorten_title",
		])
		.optional(),
	reasonParams: z
		.object({
			targetTitle: z.string().optional(),
			maxTitleLength: z.number().int().optional(),
			maxDepth: z.number().int().optional(),
			mapLabel: z.string().optional(),
		})
		.optional(),
	confidence: z.number().min(0).max(1),
	risk: z.enum(["safe", "needs_approval"]),
});

export const sessionHygieneRouter = router({
	audit: protectedProcedure
		.input(z.object({ projectId: z.string().min(1) }))
		.mutation(({ ctx, input }) => runSessionAudit(ctx, input.projectId)),
	applyFixes: protectedProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				proposals: z.array(proposalSchema).min(1).max(SESSION_FIX_LIMIT),
				actor: z.enum(["lead", "automation", "user"]).default("user"),
				summary: z.string().trim().min(1).max(500).optional(),
			}),
		)
		.mutation(({ ctx, input }) => applySessionFixes(ctx, input)),
	changes: queryProcedure
		.input(
			z.object({
				projectId: z.string().min(1),
				limit: z.number().int().positive().max(50).default(10),
			}),
		)
		.query(({ ctx, input }) =>
			listSessionChanges(ctx, input.projectId, input.limit),
		),
	getChangeSet: queryProcedure
		.input(z.object({ changeSetId: z.string().min(1) }))
		.query(({ ctx, input }) => getSessionChangeSet(ctx, input.changeSetId)),
	undoItem: protectedProcedure
		.input(z.object({ changeItemId: z.string().min(1) }))
		.mutation(({ ctx, input }) =>
			undoSessionChangeItem(ctx, input.changeItemId),
		),
	undoSet: protectedProcedure
		.input(z.object({ changeSetId: z.string().min(1) }))
		.mutation(({ ctx, input }) => undoSessionChangeSet(ctx, input.changeSetId)),
});
