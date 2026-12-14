import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useCallback } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import type {
	OpenProjectTask,
	UpdateWorkPackagePatch,
} from "../../utils/openProjectTypes";

export function useOpenProjectTaskActions() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();

	const updateMutation = cloudTrpc.openProject.updateTask.useMutation({
		onSuccess: (updated) => {
			utils.openProject.getTask.setData({ id: updated.id }, updated);
			void utils.openProject.listTasks.invalidate();
		},
		onError: (error, variables) => {
			if (error.data?.code === "CONFLICT") {
				toast.error(
					t({
						message:
							"This task was updated in OpenProject. Refreshing the latest version…",
					}),
				);
				void utils.openProject.getTask.invalidate({ id: variables.id });
				void utils.openProject.listTasks.invalidate();
				return;
			}
			toast.error(
				errorMessage(
					error,
					t({ message: "Failed to update OpenProject task" }),
				),
			);
		},
	});

	const commentMutation = cloudTrpc.openProject.addComment.useMutation({
		onSuccess: (_result, variables) => {
			void utils.openProject.listActivities.invalidate({ id: variables.id });
			void utils.openProject.listTasks.invalidate();
			toast.success(t({ message: "Comment added" }));
		},
		onError: (error) =>
			toast.error(
				errorMessage(
					error,
					t({ message: "Failed to add OpenProject comment" }),
				),
			),
	});

	const updateTask = useCallback(
		(
			task: OpenProjectTask,
			patch: Omit<UpdateWorkPackagePatch, "lockVersion">,
		) =>
			updateMutation.mutateAsync({
				id: task.id,
				lockVersion: task.lockVersion ?? 0,
				...patch,
			}),
		[updateMutation],
	);

	const addComment = useCallback(
		(id: number, raw: string) => commentMutation.mutateAsync({ id, raw }),
		[commentMutation],
	);

	return {
		updateTask,
		addComment,
		isUpdating: updateMutation.isPending,
		isCommenting: commentMutation.isPending,
	};
}
