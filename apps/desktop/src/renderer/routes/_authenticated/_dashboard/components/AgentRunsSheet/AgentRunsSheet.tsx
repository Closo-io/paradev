import { Trans, useLingui } from "@lingui/react/macro";
import { emptySnapshot, reduceMany } from "@superset/chat/core";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@superset/ui/sheet";
import { cn } from "@superset/ui/utils";
import { useQuery } from "@tanstack/react-query";
import { Bot, ExternalLink, GitBranch, Workflow } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useOpenChatSession } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { StoredChatTranscript } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/StoredChatTranscript";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export function useSessionRuns(
	workspaceId: string | null,
	sessionId: string | null,
	enabled = true,
) {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["session-runs", activeHostUrl, workspaceId, sessionId],
		queryFn: () => {
			if (!activeHostUrl || !workspaceId || !sessionId) return [];
			return getHostServiceClientByUrl(activeHostUrl).sessions.listRuns.query({
				workspaceId,
				sessionId,
			});
		},
		enabled: enabled && Boolean(activeHostUrl && workspaceId && sessionId),
		staleTime: 15_000,
	});
}

export function AgentRunsSheet({
	workspaceId,
	sessionId,
	open,
	onOpenChange,
}: {
	workspaceId: string;
	sessionId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const openChatSession = useOpenChatSession();
	const runsQuery = useSessionRuns(workspaceId, sessionId, open);
	const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);
	const [selectedId, setSelectedId] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		if (!selectedId || !runs.some((run) => run.sessionId === selectedId)) {
			setSelectedId(runs[0]?.sessionId ?? null);
		}
	}, [open, runs, selectedId]);

	const selected = runs.find((run) => run.sessionId === selectedId);
	const snapshotQuery = useQuery({
		queryKey: ["agent-run-snapshot", activeHostUrl, workspaceId, selectedId],
		queryFn: async () => {
			if (!activeHostUrl || !selectedId) return null;
			const page = await getHostServiceClientByUrl(
				activeHostUrl,
			).sessions.read.query({
				workspaceId,
				sessionId: selectedId,
				limit: 500,
			});
			if (!page.ok) return null;
			return reduceMany(emptySnapshot(), page.envelopes);
		},
		enabled: open && Boolean(activeHostUrl && selectedId),
		staleTime: 30_000,
	});

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent
				side="right"
				className="flex w-full flex-col gap-0 p-0 sm:max-w-4xl"
			>
				<SheetHeader className="shrink-0 border-b pr-10">
					<SheetTitle className="flex items-center gap-2">
						<Bot className="size-4 text-muted-foreground" />
						<Trans>Subagent runs</Trans> ({runs.length})
					</SheetTitle>
					<SheetDescription>
						<Trans>
							Technical agent and workflow runs inside this chat. Read-only;
							open one in a tab to inspect or continue it.
						</Trans>
					</SheetDescription>
				</SheetHeader>

				<div className="flex min-h-0 flex-1">
					<aside className="flex w-64 shrink-0 flex-col overflow-y-auto border-r bg-muted/20 p-2">
						{runs.map((run) => (
							<button
								key={run.sessionId}
								type="button"
								onClick={() => setSelectedId(run.sessionId)}
								className={cn(
									"mb-1 flex flex-col gap-1 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent",
									selectedId === run.sessionId && "bg-accent",
								)}
							>
								<div className="flex items-start gap-1.5">
									{run.relationType === "workflow" ? (
										<Workflow className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
									) : (
										<GitBranch className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
									)}
									<span className="min-w-0 flex-1 text-xs font-medium leading-snug">
										{run.title}
									</span>
								</div>
								<div className="flex items-center gap-1.5 pl-5 text-[10px] text-muted-foreground">
									<span>
										{run.eventCount} <Trans>events</Trans>
									</span>
									{run.status === "running" && (
										<Badge variant="secondary" className="h-4 px-1 text-[9px]">
											<Trans>Running</Trans>
										</Badge>
									)}
								</div>
							</button>
						))}
					</aside>

					<div className="flex min-w-0 flex-1 flex-col">
						{selected && (
							<div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
								<div className="min-w-0 flex-1 truncate text-sm font-medium">
									{selected.title}
								</div>
								<Button
									variant="outline"
									size="sm"
									onClick={() => {
										onOpenChange(false);
										void openChatSession({
											scopeId: workspaceId,
											sessionId: selected.sessionId,
										});
									}}
								>
									<ExternalLink className="mr-1.5 size-3.5" />
									{t({ message: "Open in tab" })}
								</Button>
							</div>
						)}
						{snapshotQuery.isLoading ? (
							<div className="p-6 text-sm text-muted-foreground">
								<Trans>Loading run…</Trans>
							</div>
						) : snapshotQuery.data && selected ? (
							<div className="flex min-h-0 flex-1 flex-col">
								<StoredChatTranscript
									chatId={selected.sessionId}
									pending={[]}
									snapshot={snapshotQuery.data}
								/>
							</div>
						) : (
							<div className="p-6 text-sm text-muted-foreground">
								<Trans>No events recorded for this run.</Trans>
							</div>
						)}
					</div>
				</div>
			</SheetContent>
		</Sheet>
	);
}
