export type MigrationRelationType =
	| "root"
	| "fork"
	| "subagent"
	| "workflow"
	| "continuation"
	| "archive";

export type MigrationSessionNode = {
	id: string;
	source: "claude-code";
	sourceSessionId: string;
	sourceAgentId: string | null;
	nativeSessionId: string | null;
	parentId: string | null;
	relationType: MigrationRelationType;
	sourcePath: string;
	contentHash: string;
	workdir: string | null;
	title: string | null;
	createdAt: string | null;
	updatedAt: string | null;
};

export type UnresolvedSession = {
	sourcePath: string;
	reason:
		| "missing_session_id"
		| "missing_agent_id"
		| "missing_parent"
		| "duplicate_id";
	parentId: string | null;
};

export type MigrationManifest = {
	version: 1;
	project: string;
	generatedAt: string;
	nodes: MigrationSessionNode[];
	unresolved: UnresolvedSession[];
	summary: {
		total: number;
		ready: number;
		needsManualMapping: number;
		identicalDuplicates: number;
		byRelationType: Record<MigrationRelationType, number>;
	};
};

export function sessionNodeId(
	sourceSessionId: string,
	sourceAgentId: string | null,
): string {
	return sourceAgentId
		? `claude-code:${sourceSessionId}:${sourceAgentId}`
		: `claude-code:${sourceSessionId}`;
}
