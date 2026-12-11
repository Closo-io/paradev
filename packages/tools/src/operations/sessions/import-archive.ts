import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { HostClient } from "../../context";
import { defineOperation } from "../../operation";
import { sessionHierarchyInput } from "./hierarchy";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsImportArchive = defineOperation({
	name: "sessions_import_archive",
	cli: ["sessions", "import-archive"],
	title: "Import archived sub-session",
	description:
		"Import a read-only archived sub-session with its hierarchy and transcript events. Returns the deterministic archive sessionId.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		harness: z.string().min(1),
		harnessSessionId: z.string().min(1).optional(),
		title: z.string().min(1).optional(),
		hierarchy: z.object(sessionHierarchyInput),
		projectId: z.string().min(1).nullable().optional(),
		repositoryPaths: z.array(z.string().min(1)).optional(),
		updatedAt: z.number().int().optional(),
		archivePath: z.string().min(1),
		replace: z.boolean().optional(),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const events = JSON.parse(
			await readFile(input.archivePath, "utf8"),
		) as Parameters<
			HostClient["sessions"]["importArchive"]["mutate"]
		>[0]["events"];
		return callSessions(() =>
			host.sessions.importArchive.mutate({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
				harness: input.harness,
				harnessSessionId: input.harnessSessionId,
				title: input.title,
				hierarchy: input.hierarchy,
				projectId: input.projectId,
				repositoryPaths: input.repositoryPaths,
				updatedAt: input.updatedAt,
				replace: input.replace,
				events,
			}),
		);
	},
	summary(output) {
		return `${output.imported ? "Imported" : "Already present"} archive session ${output.sessionId}`;
	},
});
