import { boolean, number, string } from "@superset/cli-framework";
import { sessionsImportArchive } from "@superset/tools/operations/sessions/import-archive";
import { command } from "../../../lib/command";
import {
	sessionHierarchyFromOptions,
	sessionHierarchyOptions,
	sessionWorkspaceOptions,
} from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Import a read-only archived sub-session with hierarchy",
	options: {
		...sessionWorkspaceOptions,
		...sessionHierarchyOptions,
		session: string().required().desc("Deterministic archive session ID"),
		harness: string().required().desc("Harness ID, e.g. claude-acp"),
		nativeSession: string().desc("Agent CLI session ID for later resume"),
		title: string().desc("Archive title"),
		project: string().desc("Folder project ID"),
		repository: string()
			.variadic()
			.desc("Connected repository path; repeatable"),
		updatedAt: number().desc("Last activity timestamp (epoch ms)"),
		archivePath: string().required().desc("JSON file with transcript events"),
		replace: boolean().desc("Replace the archive if it already exists"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsImportArchive,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				harness: options.harness,
				harnessSessionId: options.nativeSession,
				title: options.title,
				hierarchy: sessionHierarchyFromOptions(options),
				projectId: options.project,
				repositoryPaths: options.repository,
				updatedAt: options.updatedAt,
				archivePath: options.archivePath,
				replace: options.replace,
			},
			tools,
		);
	},
});
