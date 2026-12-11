import type { ChatRuntime } from "@superset/chat-runtime";
import type { ChatLaunchAttachment } from "../agents/agents";
import type {
	ChatSessionResult,
	CreateChatSessionInput,
} from "./session-service";
import { sessionsClientId } from "./utils/sessionsClientId";

type ChatTarget = {
	harness: string;
	label: string;
	/** `null`: the default account, with no config inherited from another chat. */
	agentConfigId?: string | null;
	attachments: ChatLaunchAttachment[];
};

export async function createChatSession(
	chat: ChatRuntime,
	target: ChatTarget,
	input: CreateChatSessionInput,
	cwd: string,
	terminalId: string = crypto.randomUUID(),
	sessionId?: string,
): Promise<ChatSessionResult> {
	const commandId = input.commandId ?? crypto.randomUUID();
	if (input.continuation) {
		const continued = await chat.commands.transitionSession({
			commandId,
			scopeId: input.workspaceId,
			sessionId: input.continuation.fromSessionId,
			harness: target.harness,
			kind: input.continuation.kind,
			notice: input.continuation.notice,
			...(input.continuation.context
				? { context: input.continuation.context }
				: {}),
			...(target.agentConfigId !== undefined
				? { agentConfigId: target.agentConfigId }
				: {}),
			...(input.model ? { modelId: input.model } : {}),
			...(input.effort ? { effortId: input.effort } : {}),
			...(input.mode ? { modeId: input.mode } : {}),
			terminalId,
			cwd,
		});
		if (input.prompt?.trim())
			chat.commands.prompt({
				commandId,
				sessionId: continued.sessionId,
				clientId: sessionsClientId(commandId),
				content: [{ type: "text", text: input.prompt }],
			});
		return {
			kind: "chat",
			sessionId: continued.sessionId,
			terminalId:
				chat.live.get(continued.sessionId)?.terminalId ?? continued.sessionId,
			label: target.label,
		};
	}
	const created = chat.commands.createSession({
		commandId,
		scopeId: input.workspaceId,
		cwd,
		harness: target.harness,
		...(target.agentConfigId !== undefined
			? { agentConfigId: target.agentConfigId }
			: {}),
		terminalId,
		...(sessionId ? { sessionId } : {}),
		...(input.model ? { modelId: input.model } : {}),
		...(input.effort ? { effortId: input.effort } : {}),
		...(input.mode ? { modeId: input.mode } : {}),
		...(input.resumeSessionId
			? { resume: { harnessSessionId: input.resumeSessionId } }
			: {}),
		hierarchy: input.hierarchy,
		projectId: input.projectId,
		repositoryPaths: input.repositoryPaths,
		...(input.sessionKind ? { sessionKind: input.sessionKind } : {}),
		...(input.title ? { title: input.title } : {}),
	});
	const content = [
		...(input.prompt?.trim()
			? [{ type: "text" as const, text: input.prompt }]
			: []),
		...target.attachments.map((attachment) => ({
			type: "attachment" as const,
			...attachment,
		})),
	];
	if (content.length)
		chat.commands.prompt({
			commandId,
			sessionId: created.sessionId,
			clientId: sessionsClientId(commandId),
			content,
		});
	return {
		kind: "chat",
		sessionId: created.sessionId,
		terminalId:
			chat.live.get(created.sessionId)?.terminalId ?? created.sessionId,
		label: target.label,
	};
}
