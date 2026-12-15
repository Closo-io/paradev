import { createFileRoute, Outlet } from "@tanstack/react-router";

import type {
	OpenProjectAssigneeFilter,
	OpenProjectStatusFilter,
} from "./components/TasksView/components/OpenProjectTasksContent/utils/openProjectFilters";
export type TasksSearch = {
	opProject?: number;
	opStatus?: OpenProjectStatusFilter;
	opAssignee?: OpenProjectAssigneeFilter;
	tab?:
		| "all"
		| "active"
		| "backlog"
		| "unstarted"
		| "started"
		| "completed"
		| "canceled";
	assignee?: string;
	label?: string;
	search?: string;
	type?: "tasks" | "linear" | "prs" | "issues";
	project?: string;
	projects?: string;
	state?: "open" | "all";
};

export const Route = createFileRoute("/_authenticated/_dashboard/tasks")({
	component: TasksLayout,
	validateSearch: (search: Record<string, unknown>): TasksSearch => ({
		opProject:
			typeof search.opProject === "number" &&
			Number.isSafeInteger(search.opProject) &&
			search.opProject > 0
				? search.opProject
				: undefined,
		opStatus:
			typeof search.opStatus === "string" &&
			/^(all|open|closed|status:[1-9][0-9]*)$/.test(search.opStatus)
				? (search.opStatus as OpenProjectStatusFilter)
				: undefined,
		opAssignee:
			typeof search.opAssignee === "string" &&
			/^(all|me|unassigned|user:[1-9][0-9]*)$/.test(search.opAssignee)
				? (search.opAssignee as OpenProjectAssigneeFilter)
				: undefined,
		tab: [
			"all",
			"active",
			"backlog",
			"unstarted",
			"started",
			"completed",
			"canceled",
		].includes(search.tab as string)
			? (search.tab as TasksSearch["tab"])
			: undefined,
		assignee:
			typeof search.assignee === "string" && !search.assignee.startsWith("ext:")
				? search.assignee
				: undefined,
		label: typeof search.label === "string" ? search.label : undefined,
		search: typeof search.search === "string" ? search.search : undefined,
		type: ["tasks", "linear", "prs", "issues"].includes(search.type as string)
			? (search.type as TasksSearch["type"])
			: undefined,
		project: typeof search.project === "string" ? search.project : undefined,
		projects: typeof search.projects === "string" ? search.projects : undefined,
		state: ["open", "all"].includes(search.state as string)
			? (search.state as TasksSearch["state"])
			: undefined,
	}),
});

function TasksLayout() {
	return <Outlet />;
}
