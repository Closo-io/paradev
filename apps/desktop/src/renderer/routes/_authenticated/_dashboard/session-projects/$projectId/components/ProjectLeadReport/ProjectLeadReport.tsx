import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { Skeleton } from "@superset/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Bot, MessageSquare } from "lucide-react";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useOpenProjectLead } from "renderer/routes/_authenticated/_dashboard/hooks/useOpenProjectLead";
import type {
	ProjectSession,
	SessionProject,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { isLeadSessionTitle } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/buildWorkspacesOverview";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

type MessagePreview = {
	id: string;
	role: "user" | "agent";
	text: string;
};

function extractMessages(envelopes: readonly unknown[]): MessagePreview[] {
	const out: MessagePreview[] = [];
	for (const raw of envelopes) {
		const item = (raw as { item?: Record<string, unknown> })?.item;
		if (!item || typeof item.id !== "string") continue;
		if (item.kind === "user_message" && Array.isArray(item.content)) {
			const text = item.content
				.flatMap((part) =>
					part &&
					typeof part === "object" &&
					(part as { type?: string }).type === "text" &&
					typeof (part as { text?: unknown }).text === "string"
						? [(part as { text: string }).text]
						: [],
				)
				.join(" ")
				.replace(/\s+/g, " ")
				.trim();
			if (text) out.push({ id: item.id, role: "user", text });
		} else if (item.kind === "agent_message" && typeof item.text === "string") {
			const text = item.text.replace(/\s+/g, " ").trim();
			if (text) out.push({ id: item.id, role: "agent", text });
		}
	}
	return out.slice(-4);
}

function statusLabel(status: ProjectSession["status"]): string {
	switch (status) {
		case "running":
		case "starting":
			return "running";
		case "awaiting_input":
			return "awaiting";
		default:
			return "idle";
	}
}

export function ProjectLeadReport({
	project,
	sessions,
}: {
	project: SessionProject;
	sessions: readonly ProjectSession[];
}) {
	const { activeHostUrl } = useLocalHostService();
	const { openProjectLead, pendingProjectId } = useOpenProjectLead();
	const lead =
		(project.leadSessionId
			? sessions.find((session) => session.sessionId === project.leadSessionId)
			: undefined) ??
		sessions.find(
			(session) =>
				!session.parentSessionId &&
				session.relationType !== "archive" &&
				(session.sessionKind ?? "dialog") === "dialog" &&
				isLeadSessionTitle(session.title),
		);

	const historyQuery = useQuery({
		queryKey: ["lead-history", activeHostUrl, lead?.scopeId, lead?.sessionId],
		queryFn: () => {
			if (!activeHostUrl || !lead) throw new Error("No lead");
			return getHostServiceClientByUrl(activeHostUrl).sessions.read.query({
				workspaceId: lead.scopeId,
				sessionId: lead.sessionId,
				limit: 40,
			});
		},
		enabled: Boolean(activeHostUrl && lead),
		placeholderData: (previous) => previous,
		staleTime: 10_000,
	});

	const messages = useMemo(
		() =>
			historyQuery.data?.ok ? extractMessages(historyQuery.data.envelopes) : [],
		[historyQuery.data],
	);

	return (
		<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
			<div className="flex items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<Bot className="size-4 text-primary" />
					<h2 className="text-sm font-semibold">
						<Trans>Tech Lead report</Trans>
					</h2>
				</div>
				<Button
					variant="outline"
					size="sm"
					disabled={pendingProjectId === project.id}
					onClick={() => void openProjectLead(project, sessions)}
				>
					{lead ? <Trans>Open lead</Trans> : <Trans>Create lead</Trans>}
				</Button>
			</div>

			{!lead ? (
				<p className="text-sm text-muted-foreground">
					<Trans>
						Assign a lead to coordinate this project's sessions, plan work and
						report progress here.
					</Trans>
				</p>
			) : (
				<>
					<div className="flex items-center gap-2 text-sm">
						<span className="min-w-0 flex-1 truncate font-medium">
							{lead.title ?? project.name}
						</span>
						<Badge
							variant={
								statusLabel(lead.status) === "awaiting"
									? "default"
									: "secondary"
							}
						>
							{statusLabel(lead.status) === "running" ? (
								<Trans>Running</Trans>
							) : statusLabel(lead.status) === "awaiting" ? (
								<Trans>Waiting for input</Trans>
							) : (
								<Trans>Idle</Trans>
							)}
						</Badge>
					</div>

					{historyQuery.isLoading ? (
						<div className="flex flex-col gap-2">
							<Skeleton className="h-14 w-full rounded-md" />
							<Skeleton className="h-14 w-full rounded-md" />
						</div>
					) : messages.length === 0 ? (
						<p className="flex items-center gap-2 text-xs text-muted-foreground">
							<MessageSquare className="size-3.5" />
							<Trans>No messages yet. Open the lead and give it a goal.</Trans>
						</p>
					) : (
						<ul className="flex flex-col gap-2">
							{messages.map((message) => (
								<li
									key={message.id}
									className="rounded-md border bg-muted/30 px-3 py-2 text-xs"
								>
									<div className="mb-0.5 font-medium text-muted-foreground">
										{message.role === "user" ? (
											<Trans>You</Trans>
										) : (
											<Trans>Lead</Trans>
										)}
									</div>
									<p className="line-clamp-3 whitespace-pre-wrap text-foreground/90">
										{message.text}
									</p>
								</li>
							))}
						</ul>
					)}
				</>
			)}
		</section>
	);
}
