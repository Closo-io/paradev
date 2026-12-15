import { z } from "zod";

const operationBase = {
	label: z.string().trim().min(1).max(200),
	detail: z.string().trim().min(1).max(1000).optional(),
};

export const directorOperationSchema = z.discriminatedUnion("kind", [
	z.object({
		...operationBase,
		kind: z.literal("create_project"),
		name: z.string().trim().min(1).max(120),
		path: z.string().min(1).optional(),
		repositoryPaths: z.array(z.string().min(1)).max(20).default([]),
	}),
	z.object({
		...operationBase,
		kind: z.literal("assign_lead"),
		projectId: z.string().min(1),
		agent: z.string().min(1).optional(),
		title: z.string().trim().min(1).max(120).optional(),
	}),
	z.object({
		...operationBase,
		kind: z.literal("move_sessions"),
		sessionIds: z.array(z.string().min(1)).min(1).max(50),
		targetProjectId: z.string().min(1).nullable().optional(),
		parentSessionId: z.string().min(1).nullable().optional(),
	}),
	z.object({
		...operationBase,
		kind: z.literal("archive_sessions"),
		sessionIds: z.array(z.string().min(1)).min(1).max(50),
	}),
	z.object({
		...operationBase,
		kind: z.literal("message_lead"),
		projectId: z.string().min(1),
		prompt: z.string().trim().min(1).max(20_000),
	}),
]);

export const directorOperationsSchema = z
	.array(directorOperationSchema)
	.min(1)
	.max(50);

export type DirectorOperation = z.infer<typeof directorOperationSchema>;

export type DirectorPlanOperationView = {
	kind: DirectorOperation["kind"];
	label: string;
	detail?: string;
};

export function toOperationView(
	operation: DirectorOperation,
): DirectorPlanOperationView {
	return {
		kind: operation.kind,
		label: operation.label,
		...(operation.detail ? { detail: operation.detail } : {}),
	};
}
