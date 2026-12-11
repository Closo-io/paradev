import { Trans } from "@lingui/react/macro";
import { Bot, ChevronRight } from "lucide-react";
import { useState } from "react";
import { AgentRunsSheet, useSessionRuns } from "../AgentRunsSheet";

export function SessionRunsBar({
	workspaceId,
	sessionId,
}: {
	workspaceId: string;
	sessionId: string;
}) {
	const [open, setOpen] = useState(false);
	const runsQuery = useSessionRuns(workspaceId, sessionId);
	const runs = runsQuery.data ?? [];
	if (runs.length === 0) return null;

	const latest = runs[runs.length - 1];
	return (
		<>
			<button
				type="button"
				onClick={() => setOpen(true)}
				className="flex h-8 shrink-0 items-center gap-2 border-t bg-muted/20 px-4 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
			>
				<Bot className="size-3.5 shrink-0" />
				<span className="shrink-0 font-medium">
					<Trans>Subagent runs</Trans> ({runs.length})
				</span>
				{latest && (
					<span className="min-w-0 flex-1 truncate text-muted-foreground/80">
						{latest.title}
					</span>
				)}
				<ChevronRight className="ml-auto size-3.5 shrink-0" />
			</button>
			<AgentRunsSheet
				workspaceId={workspaceId}
				sessionId={sessionId}
				open={open}
				onOpenChange={setOpen}
			/>
		</>
	);
}
