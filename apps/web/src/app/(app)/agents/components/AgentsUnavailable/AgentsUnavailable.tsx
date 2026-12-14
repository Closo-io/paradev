import { Trans } from "@lingui/react/macro";
import { Bot } from "lucide-react";

export function AgentsUnavailable() {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
			<div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
				<Bot className="size-6" />
			</div>
			<h2 className="text-lg font-medium">
				<Trans>Agents are not configured on this server</Trans>
			</h2>
			<p className="max-w-md text-sm text-muted-foreground">
				<Trans>
					Cloud agents are disabled in this deployment. Set AGENTS_URL on the
					web server to enable them.
				</Trans>
			</p>
		</div>
	);
}
