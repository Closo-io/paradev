import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { cn } from "@superset/ui/utils";
import { LoaderCircle, Plus } from "lucide-react";
import {
	matchesActiveChat,
	useActiveWorkspaceChatSessionId,
} from "renderer/routes/_authenticated/_dashboard/hooks/useActiveWorkspaceChatSessionId";
import { useOpenProjectLead } from "renderer/routes/_authenticated/_dashboard/hooks/useOpenProjectLead";
import {
	useOpenChatSession,
	useProjectSessions,
	useSessionProjects,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import type { CompanyDirectorOverview } from "../../../../hooks/useCompanyDirector";
import { resolveProjectLeadPresentation } from "../../../../utils/directorSidebar";
import { SessionElapsed } from "../SessionElapsed";

export function ProjectLeadRow({
	projectId,
	overviewProject,
}: {
	projectId: string;
	overviewProject?: CompanyDirectorOverview["projects"][number];
}) {
	const { t } = useLingui();
	const projectsQuery = useSessionProjects();
	const sessionsQuery = useProjectSessions(projectId);
	const openChatSession = useOpenChatSession();
	const { openProjectLead, pendingProjectId } = useOpenProjectLead();
	const activeChatIds = useActiveWorkspaceChatSessionId();

	const project = projectsQuery.data?.find((item) => item.id === projectId);
	const sessions = sessionsQuery.data ?? [];
	const leadSessionId =
		overviewProject?.leadSessionId ?? project?.leadSessionId ?? null;
	const lead = leadSessionId
		? sessions.find((row) => row.sessionId === leadSessionId)
		: undefined;
	const isActive = lead
		? activeChatIds.sessionId
			? lead.sessionId === activeChatIds.sessionId ||
				!!lead.familySessionIds?.includes(activeChatIds.sessionId)
			: matchesActiveChat(activeChatIds, lead)
		: false;
	const isPending = pendingProjectId === projectId;

	const presentation = resolveProjectLeadPresentation({
		leadSessionId,
		leadStatus:
			lead?.live && lead.status === "running"
				? "working"
				: lead?.live && lead.status === "awaiting_input"
					? "waiting"
					: (overviewProject?.leadStatus ??
						(leadSessionId ? "idle" : "unassigned")),
		runningCount: overviewProject?.runningCount ?? lead?.runCount ?? 0,
	});

	if (!project) return null;

	const handleClick = () => {
		if (isPending) return;
		if (lead) {
			void openChatSession(lead);
			return;
		}
		if (leadSessionId && overviewProject?.leadWorkspaceId) {
			void openChatSession({
				scopeId: overviewProject.leadWorkspaceId,
				sessionId: leadSessionId,
			});
			return;
		}
		void openProjectLead(project, sessions);
	};

	return (
		<button
			type="button"
			onClick={handleClick}
			disabled={isPending}
			aria-current={isActive ? "page" : undefined}
			title={
				presentation.kind === "assign"
					? t({ message: "Assign project lead" })
					: t({ message: "Open lead" })
			}
			className={cn(
				"mr-1 flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground motion-reduce:transition-none",
				isActive && "bg-fill-selected text-foreground",
			)}
		>
			{isPending ? (
				<SpinningIcon
					icon={LoaderCircle}
					className="size-3 animate-spin motion-reduce:animate-none"
				/>
			) : lead?.runningSince && lead.live && !lead.closedByUser ? (
				<SessionElapsed start={lead.runningSince} />
			) : presentation.kind === "assign" ? (
				<Plus className="size-3" />
			) : (
				<span
					className={cn(
						"size-1.5 rounded-full",
						presentation.kind === "waiting"
							? "bg-amber-500"
							: presentation.kind === "working"
								? "bg-primary"
								: "bg-emerald-600",
					)}
				/>
			)}
			<Trans>Lead</Trans>
		</button>
	);
}
