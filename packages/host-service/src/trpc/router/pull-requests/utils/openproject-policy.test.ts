import { describe, expect, mock, test } from "bun:test";
import type { ApiClient } from "../../../../types";
import {
	enforceOpenProjectPrPolicy,
	postOpenProjectPrComment,
} from "./openproject-policy";

describe("host-service OpenProject PR policy", () => {
	test("blocks PR creation when the cloud policy rejects the title", async () => {
		const validatePr = mock(async () => {
			throw Object.assign(new Error("Link an OpenProject task"), {
				code: "PRECONDITION_FAILED",
			});
		});
		const api = {
			openProject: { validatePr: { mutate: validatePr } },
		} as never as ApiClient;
		await expect(
			enforceOpenProjectPrPolicy(api, {
				title: "Fix login",
				branch: "fix-login",
			}),
		).rejects.toThrow(/Link an OpenProject task/);
		expect(validatePr).toHaveBeenCalledTimes(1);
	});

	test("posts the comment only after a compliant PR passes", async () => {
		const validatePr = mock(async () => ({ ok: true, taskId: 142 }));
		const addComment = mock(async () => ({ id: 9001 }));
		const api = {
			openProject: {
				validatePr: { mutate: validatePr },
				addComment: { mutate: addComment },
			},
		} as never as ApiClient;

		const { taskId } = await enforceOpenProjectPrPolicy(api, {
			title: "OP-142: fix login",
			branch: "OP-142-fix-login",
			openProjectComment: "Done",
		});
		expect(taskId).toBe(142);
		expect(addComment).not.toHaveBeenCalled();

		const result = await postOpenProjectPrComment(api, taskId, "Done");
		expect(result).toEqual({ status: "posted", activityId: 9001 });
		expect(addComment).toHaveBeenCalledWith({ id: 142, raw: "Done" });
	});

	test("reports a comment failure without throwing away the created PR", async () => {
		const api = {
			openProject: {
				addComment: {
					mutate: async () => {
						throw new Error("OpenProject host is unreachable");
					},
				},
			},
		} as never as ApiClient;
		expect(await postOpenProjectPrComment(api, 142, "Done")).toEqual({
			status: "failed",
			error: "OpenProject host is unreachable",
		});
	});
});
