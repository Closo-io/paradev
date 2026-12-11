import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionProjectsCreate = defineOperation({
	name: "session_projects_create",
	cli: ["session-projects", "create"],
	title: "Create folder project",
	description:
		"Create a logical project folder that can connect sessions to multiple repositories.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		hostId: z.string().min(1),
		name: z.string().min(1),
		path: z.string().min(1),
		repositoryPaths: z.array(z.string().min(1)).default([]),
	}),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		return host.sessionProjects.create.mutate(input);
	},
	summary(output) {
		return `${output.name}: ${output.id}`;
	},
});

export const sessionProjectsList = defineOperation({
	name: "session_projects_list",
	cli: ["session-projects", "list"],
	title: "List folder projects",
	description: "List logical project folders and their connected repositories.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ hostId: z.string().min(1) }),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		return host.sessionProjects.list.query();
	},
	summary(output) {
		return `${output.length} folder projects`;
	},
});

export const sessionProjectsSetRepositories = defineOperation({
	name: "session_projects_set_repositories",
	cli: ["session-projects", "set-repositories"],
	title: "Connect project repositories",
	description: "Set the repository paths available to a folder project.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		hostId: z.string().min(1),
		projectId: z.string().min(1),
		repositoryPaths: z.array(z.string().min(1)),
	}),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		return host.sessionProjects.setRepositories.mutate({
			projectId: input.projectId,
			repositoryPaths: input.repositoryPaths,
		});
	},
	summary(output) {
		return output.updated ? "Repositories updated" : "Project not found";
	},
});

export const sessionsOrganize = defineOperation({
	name: "sessions_organize",
	cli: ["sessions", "organize"],
	title: "Organize chat session",
	description:
		"Move a session to a project, nest or promote it, and connect repository paths.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		projectId: z.string().min(1).nullable().optional(),
		parentSessionId: z.string().min(1).nullable().optional(),
		repositoryPaths: z.array(z.string().min(1)).optional(),
		title: z.string().trim().min(1).optional(),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return callSessions(() =>
			host.sessions.organize.mutate({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
				projectId: input.projectId,
				parentSessionId: input.parentSessionId,
				repositoryPaths: input.repositoryPaths,
				title: input.title,
			}),
		);
	},
	summary(output) {
		return `Updated organization for ${output.sessionId}`;
	},
});
