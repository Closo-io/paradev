import { boolean, string } from "@superset/cli-framework";
import { sessionProjectsList } from "@superset/tools/operations/sessions/organize";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List logical project folders",
	options: {
		host: string().required().desc("Host machine ID"),
		local: boolean().desc("Use the local host"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			sessionProjectsList,
			{ hostId: options.host },
			createCliToolContext(ctx, { host: options.host, local: options.local }),
		),
});
