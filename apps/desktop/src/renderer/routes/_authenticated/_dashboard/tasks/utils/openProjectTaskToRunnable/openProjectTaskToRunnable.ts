import {
	isClosoTracker,
	isFeatureTask,
	slugifyOpenProjectBranch,
	withAtlasChecklist,
} from "@superset/shared/open-project";
import type { RunnableTask } from "../../components/RunInWorkspacePopover";
import type { OpenProjectTask } from "../openProjectTypes";

export function openProjectTaskToRunnable(task: OpenProjectTask): RunnableTask {
	return {
		id: null,
		slug: task.key,
		title: task.subject,
		description: [
			isClosoTracker(task.url) && isFeatureTask(task.type?.name, task.subject)
				? withAtlasChecklist(task.description)
				: task.description,
			`Link: ${task.url}`,
		]
			.filter(Boolean)
			.join("\n\n"),
		branch: slugifyOpenProjectBranch(task.id, task.subject),
	};
}
