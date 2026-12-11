import { z } from "zod";

export const sessionHierarchyInput = {
	parentSessionId: z.string().min(1).optional(),
	relationType: z.enum([
		"root",
		"fork",
		"subagent",
		"workflow",
		"continuation",
		"archive",
	]),
	source: z.string().min(1),
	sourceSessionId: z.string().min(1).optional(),
	sourceAgentId: z.string().min(1).optional(),
	importBatchId: z.string().min(1).optional(),
	sourcePath: z.string().min(1).optional(),
	contentHash: z.string().min(1).optional(),
} satisfies Record<string, z.ZodType>;
