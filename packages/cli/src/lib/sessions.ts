import { boolean, string } from "@superset/cli-framework";

export const sessionHierarchyOptions = {
	parentSession: string().desc("Parent Paradev chat session ID"),
	relation: string()
		.enum("root", "fork", "subagent", "workflow", "continuation", "archive")
		.default("root")
		.desc("Relationship to the parent session"),
	source: string().default("paradev").desc("Source agent or importer"),
	sourceSession: string().desc("Source root session ID"),
	sourceAgent: string().desc("Source subagent ID"),
	importBatch: string().desc("Import batch ID"),
	sourcePath: string().desc("Source transcript path"),
	contentHash: string().desc("SHA-256 of the source transcript"),
};

export function sessionHierarchyFromOptions(options: {
	parentSession?: string;
	relation:
		| "root"
		| "fork"
		| "subagent"
		| "workflow"
		| "continuation"
		| "archive";
	source: string;
	sourceSession?: string;
	sourceAgent?: string;
	importBatch?: string;
	sourcePath?: string;
	contentHash?: string;
}) {
	return {
		parentSessionId: options.parentSession,
		relationType: options.relation,
		source: options.source,
		sourceSessionId: options.sourceSession,
		sourceAgentId: options.sourceAgent,
		importBatchId: options.importBatch,
		sourcePath: options.sourcePath,
		contentHash: options.contentHash,
	};
}

export const sessionWorkspaceOptions = {
	workspace: string().required().desc("Workspace ID"),
	host: string().desc(
		"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
	),
	local: boolean().desc("The workspace is on this machine"),
};
