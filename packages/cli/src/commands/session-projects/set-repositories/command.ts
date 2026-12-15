import { boolean, string } from "@superset/cli-framework";
import { sessionProjectsSetRepositories } from "@superset/tools/operations/sessions/organize";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Connect repository paths to a logical project",
	options: {
		project: string().required().desc("Folder project ID"),
		repository: string()
			.variadic()
			.required()
			.desc("Repository path; repeatable"),
		host: string().required().desc("Host machine ID"),
		local: boolean().desc("Use the local host"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			sessionProjectsSetRepositories,
			{
				hostId: options.host,
				projectId: options.project,
				repositoryPaths: options.repository,
			},
			createCliToolContext(ctx, { host: options.host, local: options.local }),
		),
});
