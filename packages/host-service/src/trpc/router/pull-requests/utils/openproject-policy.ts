import type { ApiClient } from "../../../../types";

export interface OpenProjectPolicyInput {
	title: string;
	branch?: string;
	body?: string;
	openProjectComment?: string;
}

export async function enforceOpenProjectPrPolicy(
	api: ApiClient,
	input: OpenProjectPolicyInput,
): Promise<{ taskId: number | null }> {
	try {
		const result = await api.openProject.validatePr.mutate({
			title: input.title,
			...(input.branch ? { branch: input.branch } : {}),
			...(input.body ? { body: input.body } : {}),
			...(input.openProjectComment
				? { openProjectComment: input.openProjectComment }
				: {}),
		});
		return { taskId: result.taskId };
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "NOT_FOUND" &&
			String(error).includes("No procedure found")
		) {
			console.warn(
				"[pull-requests] cloud API has no openProject.validatePr yet; skipping policy check",
			);
			return { taskId: null };
		}
		throw error;
	}
}

export async function postOpenProjectPrComment(
	api: ApiClient,
	taskId: number | null,
	raw: string | undefined,
): Promise<
	| { status: "posted"; activityId: number }
	| { status: "failed"; error: string }
	| null
> {
	if (!taskId || !raw?.trim()) return null;
	try {
		const result = await api.openProject.addComment.mutate({
			id: taskId,
			raw: raw.trim(),
		});
		return { status: "posted", activityId: result.id };
	} catch (error) {
		return {
			status: "failed",
			error: error instanceof Error ? error.message : String(error),
		};
	}
}
