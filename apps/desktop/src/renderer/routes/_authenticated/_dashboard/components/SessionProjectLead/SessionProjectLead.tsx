import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Compass, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import {
	matchesActiveChat,
	useActiveWorkspaceChatSessionId,
} from "renderer/routes/_authenticated/_dashboard/hooks/useActiveWorkspaceChatSessionId";
import { useOpenProjectLead } from "renderer/routes/_authenticated/_dashboard/hooks/useOpenProjectLead";
import {
	type ProjectSession,
	type SessionProject,
	useOpenChatSession,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { leadTitle } from "renderer/routes/_authenticated/_dashboard/utils/leadTitle";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

interface SessionProjectLeadProps {
	project: SessionProject;
	sessions: readonly ProjectSession[];
	variant: "sidebar" | "card";
}

export function SessionProjectLead({
	project,
	sessions,
	variant,
}: SessionProjectLeadProps) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const openChatSession = useOpenChatSession();
	const { openProjectLead, pendingProjectId } = useOpenProjectLead();
	const activeChatIds = useActiveWorkspaceChatSessionId();
	const [isClearing, setIsClearing] = useState(false);

	const lead = project.leadSessionId
		? sessions.find(
				(session) =>
					session.sessionId === project.leadSessionId &&
					session.sessionKind === "project_lead",
			)
		: undefined;
	const isPending = pendingProjectId === project.id;
	const isActive = lead ? matchesActiveChat(activeChatIds, lead) : false;

	const handleClear = async () => {
		if (!activeHostUrl || isClearing) return;
		setIsClearing(true);
		try {
			await getHostServiceClientByUrl(
				activeHostUrl,
			).sessionProjects.setLead.mutate({
				projectId: project.id,
				leadSessionId: null,
			});
			await Promise.all([
				queryClient.invalidateQueries({
					queryKey: ["session-projects", activeHostUrl],
				}),
				queryClient.invalidateQueries({
					queryKey: ["project-sessions", activeHostUrl, project.id],
				}),
			]);
		} catch (error) {
			toast.error(
				t({ message: `Failed to update lead: ${errorMessage(error)}` }),
			);
		} finally {
			setIsClearing(false);
		}
	};

	if (variant === "sidebar") {
		if (!lead) {
			return (
				<button
					type="button"
					disabled={isPending}
					onClick={() => void openProjectLead(project, sessions)}
					className="group/lead-empty mx-2 mb-1.5 flex min-h-8 w-[calc(100%-1rem)] items-center gap-2 rounded-md border border-dashed border-border/70 bg-muted/10 px-2 py-1 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50"
				>
					<span className="flex size-5 shrink-0 items-center justify-center rounded border border-border/60 bg-background text-muted-foreground transition-colors group-hover/lead-empty:border-primary/30 group-hover/lead-empty:text-primary">
						<Compass className="size-3" />
					</span>
					<span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground transition-colors group-hover/lead-empty:text-foreground">
						{isPending ? (
							<Trans>Creating lead…</Trans>
						) : (
							<Trans>Project lead</Trans>
						)}
					</span>
					<Plus className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover/lead-empty:text-primary" />
				</button>
			);
		}

		return (
			<ContextMenu>
				<ContextMenuTrigger asChild>
					<button
						type="button"
						aria-current={isActive ? "true" : undefined}
						onClick={() => {
							void openChatSession(lead);
						}}
						className={cn(
							"group/lead mx-2 mb-1.5 flex min-h-9 w-[calc(100%-1rem)] items-center gap-2 rounded-md border px-2 py-1 text-left transition-colors",
							isActive
								? "border-primary/50 bg-primary/10"
								: "border-border/60 bg-muted/30 hover:border-primary/40 hover:bg-primary/5",
						)}
					>
						<span
							className={cn(
								"flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors",
								isActive
									? "border-primary/40 bg-primary/15 text-primary"
									: "border-border/60 bg-background text-muted-foreground group-hover/lead:border-primary/30 group-hover/lead:text-primary",
							)}
						>
							<Bot className="size-3.5" />
						</span>
						<span className="flex min-w-0 flex-1 flex-col gap-0.5">
							<span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
								<Trans>Project lead</Trans>
								{isActive && (
									<span
										title={t({ message: "Open now" })}
										className="size-1.5 rounded-full bg-primary"
									/>
								)}
							</span>
							<span
								className={cn(
									"truncate text-xs font-medium transition-colors",
									isActive
										? "text-foreground"
										: "text-foreground/80 group-hover/lead:text-foreground",
								)}
							>
								{lead.title
									? leadTitle(lead.title, t({ message: "Project lead" }))
									: project.name}
							</span>
						</span>
					</button>
				</ContextMenuTrigger>
				<ContextMenuContent>
					<ContextMenuItem onSelect={() => void openChatSession(lead)}>
						<Bot className="mr-2 size-4" />
						<Trans>Open lead</Trans>
					</ContextMenuItem>
					<ContextMenuItem onSelect={() => void handleClear()}>
						<Trans>Unlink lead</Trans>
					</ContextMenuItem>
				</ContextMenuContent>
			</ContextMenu>
		);
	}

	return (
		<div
			className={cn(
				"flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3",
				lead ? "border-border/60 bg-muted/30" : "border-dashed bg-muted/30",
			)}
		>
			<div className="flex min-w-0 items-center gap-3">
				<div className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background">
					{lead ? (
						<Bot className="size-4.5 text-primary" />
					) : (
						<Sparkles className="size-4.5 text-muted-foreground" />
					)}
				</div>
				<div className="min-w-0">
					<div className="text-sm font-medium">
						{lead ? (
							lead.title ? (
								leadTitle(lead.title, t({ message: "Project lead" }))
							) : (
								project.name
							)
						) : (
							<Trans>No project lead yet</Trans>
						)}
					</div>
					<div className="text-xs text-muted-foreground">
						{lead ? (
							<Trans>
								Knows the project's sessions, repositories and goals
							</Trans>
						) : (
							<Trans>
								Plans across sessions, tracks tasks and reviews progress
							</Trans>
						)}
					</div>
				</div>
			</div>
			<div className="flex shrink-0 items-center gap-2">
				{lead && (
					<button
						type="button"
						onClick={() => void handleClear()}
						disabled={isClearing}
						className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
					>
						<Trans>Unlink</Trans>
					</button>
				)}
				<button
					type="button"
					disabled={isPending}
					onClick={() => void openProjectLead(project, sessions)}
					className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-xs font-medium transition-colors hover:bg-accent disabled:opacity-50"
				>
					<Bot className="size-3.5" />
					{isPending ? (
						<Trans>Creating…</Trans>
					) : lead ? (
						<Trans>Open lead</Trans>
					) : (
						<Trans>Create lead</Trans>
					)}
				</button>
			</div>
		</div>
	);
}
