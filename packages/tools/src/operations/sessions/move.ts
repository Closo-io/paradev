import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsMove = defineOperation({
	name: "sessions_move",
	cli: ["sessions", "move"],
	title: "Move chat session",
	description:
		"Move a stopped chat session to another workspace while preserving its hierarchy links.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		targetWorkspaceId: z.string().uuid(),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return callSessions(() =>
			host.sessions.move.mutate({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
				targetWorkspaceId: input.targetWorkspaceId,
			}),
		);
	},
	summary(output) {
		return `Moved session ${output.sessionId} to workspace ${output.workspaceId}`;
	},
});
