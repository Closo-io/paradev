import { string } from "@superset/cli-framework";
import { sessionsMove } from "@superset/tools/operations/sessions/move";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Move a stopped chat session to another workspace",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Paradev chat session ID"),
		targetWorkspace: string().required().desc("Target workspace ID"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsMove,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				targetWorkspaceId: options.targetWorkspace,
			},
			tools,
		);
	},
});
