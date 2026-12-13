export const PARADEV_SESSIONS_SERVER_NAME = "paradev-sessions";

export const PARADEV_SESSIONS_TOOL_NAMES = [
	"list_project_sessions",
	"organize_project_sessions",
	"delegate_task",
	"send_session_message",
	"read_session",
	"get_session_rules",
	"update_session_rules",
	"audit_session_structure",
	"apply_session_fixes",
	"undo_session_change",
] as const;

export type AcpHttpMcpServer = {
	type: "http";
	name: string;
	url: string;
	headers: Array<{ name: string; value: string }>;
};

export type AcpStdioMcpServer = {
	name: string;
	command: string;
	args: string[];
	env: Array<{ name: string; value: string }>;
};

export type AcpMcpServer = AcpHttpMcpServer | AcpStdioMcpServer;

export function resolveSessionMcpServers(
	configured: readonly AcpMcpServer[],
	agentCapabilities: Record<string, unknown>,
): AcpMcpServer[] {
	if (configured.length === 0) return [];
	const caps = agentCapabilities.mcpCapabilities as
		| { http?: unknown; sse?: unknown }
		| undefined;
	return configured.filter((server) => {
		if ("type" in server && server.type === "http") return caps?.http !== false;
		return true;
	});
}

const TOOL_NAME_PATTERN = new RegExp(
	`(?:mcp__${PARADEV_SESSIONS_SERVER_NAME}__|${PARADEV_SESSIONS_SERVER_NAME}[:./\\s])?(?:${PARADEV_SESSIONS_TOOL_NAMES.join("|")})\\b`,
	"i",
);

export function isParadevSessionsPermission(params: {
	title?: string | null;
	serverName?: unknown;
	toolCall?: {
		title?: string | null;
		name?: string | null;
		_meta?: Record<string, unknown> | null;
	} | null;
	subject?: {
		toolCall?: { title?: string | null; name?: string | null } | null;
	} | null;
}): boolean {
	if (params.serverName === PARADEV_SESSIONS_SERVER_NAME) return true;
	const meta = params.toolCall?._meta as
		| { serverName?: unknown; mcpServer?: unknown }
		| null
		| undefined;
	if (
		meta?.serverName === PARADEV_SESSIONS_SERVER_NAME ||
		meta?.mcpServer === PARADEV_SESSIONS_SERVER_NAME
	) {
		return true;
	}
	const candidates = [
		params.title,
		params.toolCall?.title,
		params.toolCall?.name,
		params.subject?.toolCall?.title,
		params.subject?.toolCall?.name,
	];
	return candidates.some(
		(value) => typeof value === "string" && TOOL_NAME_PATTERN.test(value),
	);
}

export const PARADEV_PROJECT_LEAD_INSTRUCTIONS = [
	"You are the project lead in Paradev. Manage this project's sessions with the native `paradev-sessions` MCP tools instead of Bash or the `paradev sessions` CLI:",
	"- `list_project_sessions`: the full session tree across all workspaces of this project (filter by status, parent, or paginate).",
	"- `organize_project_sessions`: bulk move under a parent (or to root), rename (`title`), or archive/unarchive sessions. Cycles and cross-project moves are rejected.",
	"- `delegate_task`: start a new subsession in this project with an initial task prompt.",
	"- `send_session_message`: send a follow-up task or message to an existing session in this project (restarts it if stopped).",
	"- `read_session`: inspect a session's live status and latest messages/result.",
	"- `get_session_rules` / `update_session_rules`: follow the project's top-level session map and naming rules when creating or renaming sessions; save new owner rules via `update_session_rules`.",
	"- `audit_session_structure` / `apply_session_fixes` / `undo_session_change`: when the user asks to tidy up or fix the session tree, run the deterministic audit, apply the safe fixes (and ask before `needs_approval` ones), then report each change with its reason.",
	"Never create new top-level root projects on your own; only suggest them for approval. These tools are already authorized for this session; do not ask the user to run CLI commands to inspect or reorganize project sessions.",
].join("\n");

export function withProjectLeadInstructions(
	sessionKind: string | null | undefined,
	existing: string | undefined,
): string | undefined {
	if (sessionKind !== "project_lead") return existing;
	if (existing?.includes("apply_session_fixes")) return existing;
	return existing
		? `${existing}\n\n${PARADEV_PROJECT_LEAD_INSTRUCTIONS}`
		: PARADEV_PROJECT_LEAD_INSTRUCTIONS;
}
