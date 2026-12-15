import { SessionElapsed } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/components/DashboardSidebarProjectSection/components/SessionElapsed";
import "./DirectorNavRow.css";
import { Trans, useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Compass } from "lucide-react";
import { useState } from "react";
import { useActiveWorkspaceChatSessionId } from "renderer/routes/_authenticated/_dashboard/hooks/useActiveWorkspaceChatSessionId";
import {
	useCompanyDirectorOverview,
	useOpenDirector,
} from "../../hooks/useCompanyDirector";
export function DirectorNavRow({
	isCollapsed = false,
}: {
	isCollapsed?: boolean;
}) {
	const { t } = useLingui();
	const { overview, isSupported } = useCompanyDirectorOverview();
	const openDirector = useOpenDirector();
	const [isOpening, setIsOpening] = useState(false);

	const director = overview?.director ?? null;
	const alerts =
		(director?.pendingRequests ?? 0) + (director?.goalsForReview ?? 0);
	const active = useActiveWorkspaceChatSessionId();
	const current =
		!!director?.sessionId && active.sessionId === director.sessionId;
	const handleLabel = t({ message: "Coordinator" });
	const handleOpen = async () => {
		if (isOpening) return;
		setIsOpening(true);
		try {
			await openDirector(director);
		} finally {
			setIsOpening(false);
		}
	};

	if (!isSupported) return null;
	const button = (
		<button
			type="button"
			onClick={() => void handleOpen()}
			disabled={isOpening}
			aria-label={handleLabel}
			aria-current={current ? "page" : undefined}
			className={
				isCollapsed
					? "grid size-8 place-items-center rounded-md hover:bg-fill-hover"
					: "sidebar-command"
			}
		>
			{isCollapsed ? (
				<span className="relative">
					<Compass className="size-4" />
					{alerts > 0 && (
						<span className="absolute -right-2 -top-2 rounded-full bg-primary px-1 text-[10px] text-primary-foreground">
							{alerts}
						</span>
					)}
				</span>
			) : (
				<>
					<span className="min-w-0 flex-1 truncate">{handleLabel}</span>
					<span className="text-xs text-muted-foreground tabular-nums">
						{isOpening ? (
							<Trans>Loading…</Trans>
						) : alerts > 0 ? (
							<span className="text-amber-700 dark:text-amber-300">
								<Trans>Ready for review</Trans> · {alerts}
							</span>
						) : director?.status === "plan_ready" ? (
							<Trans>Ready for review</Trans>
						) : overview?.stats.waiting ? (
							<span className="text-amber-700 dark:text-amber-300">
								<Trans>Needs input</Trans> · {overview.stats.waiting}
							</span>
						) : director?.status === "working" ||
							director?.status === "thinking" ? (
							director.runningSince ? (
								<SessionElapsed start={director.runningSince} />
							) : (
								<Trans>Starting…</Trans>
							)
						) : null}
					</span>
				</>
			)}
		</button>
	);
	if (!isCollapsed) return button;
	return (
		<Tooltip delayDuration={300}>
			<TooltipTrigger asChild>{button}</TooltipTrigger>
			<TooltipContent side="right">{handleLabel}</TooltipContent>
		</Tooltip>
	);
}
