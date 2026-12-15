import { boolean, string } from "@superset/cli-framework";
import { sessionProjectsCreate } from "@superset/tools/operations/sessions/organize";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Create a logical project folder",
	options: {
		name: string().required().desc("Project name"),
		path: string().required().desc("Working folder path"),
		repository: string()
			.variadic()
			.desc("Connected repository path; repeatable"),
		host: string().required().desc("Host machine ID"),
		local: boolean().desc("Use the local host"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			sessionProjectsCreate,
			{
				hostId: options.host,
				name: options.name,
				path: options.path,
				repositoryPaths: options.repository ?? [],
			},
			createCliToolContext(ctx, { host: options.host, local: options.local }),
		),
});
