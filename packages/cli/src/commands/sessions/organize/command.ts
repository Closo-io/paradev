import { boolean, string } from "@superset/cli-framework";
import { sessionsOrganize } from "@superset/tools/operations/sessions/organize";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Move, nest or promote a chat session and connect repositories",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID"),
		project: string().desc("Folder project ID"),
		parentSession: string().desc("Parent session ID; omit to leave unchanged"),
		promote: boolean().desc("Promote the session to the root"),
		repository: string().variadic().desc("Repository path; repeatable"),
		title: string().desc("Rename the session"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsOrganize,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				projectId: options.project,
				parentSessionId: options.promote ? null : options.parentSession,
				repositoryPaths: options.repository,
				title: options.title,
			},
			tools,
		);
	},
});
