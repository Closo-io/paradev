import { chatSessionsLocal } from "@superset/chat-runtime";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { protectedProcedure } from "../../index";
import { requireChatSession, requireSessionWorkspace } from "./session-service";

export const moveSession = protectedProcedure
	.input(
		z.object({
			workspaceId: z.string().uuid(),
			sessionId: z.string().min(1),
			targetWorkspaceId: z.string().uuid(),
		}),
	)
	.mutation(({ ctx, input }) => {
		const { chat, session } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		requireSessionWorkspace(ctx, input.targetWorkspaceId);
		const live = chat.live.get(input.sessionId);
		if (live && live.state.status !== "dead") {
			throw new Error("Stop the session before moving it to another workspace");
		}
		chat.db
			.update(chatSessionsLocal)
			.set({ scopeId: input.targetWorkspaceId })
			.where(eq(chatSessionsLocal.sessionId, session.sessionId))
			.run();
		return {
			sessionId: session.sessionId,
			workspaceId: input.targetWorkspaceId,
		};
	});
