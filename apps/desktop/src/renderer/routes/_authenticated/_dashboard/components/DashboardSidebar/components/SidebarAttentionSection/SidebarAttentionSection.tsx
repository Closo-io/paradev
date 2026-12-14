import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import {
	matchesActiveChat,
	useActiveWorkspaceChatSessionId,
} from "renderer/routes/_authenticated/_dashboard/hooks/useActiveWorkspaceChatSessionId";
import { useOpenChatSession } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import type { CompanyDirectorOverview } from "../../hooks/useCompanyDirector";
import { extractAttentionCode } from "../../utils/directorSidebar";

export function SidebarAttentionSection({
	attention,
}: {
	attention: CompanyDirectorOverview["attention"];
}) {
	const { t } = useLingui();
	const openChatSession = useOpenChatSession();
	const activeChatIds = useActiveWorkspaceChatSessionId();

	const [expanded, setExpanded] = useState(false);
	const [limit, setLimit] = useState(5);
	const items = attention.filter((item) => item.status !== "running");
	if (!items.length) return null;
	return (
		<section
			className="mx-2 mt-1"
			aria-label={t({ message: "Needs attention" })}
		>
			<button
				type="button"
				className="sidebar-command w-full text-muted-foreground"
				aria-expanded={expanded}
				onClick={() => {
					setExpanded(!expanded);
					setLimit(5);
				}}
			>
				<ChevronRight
					className={cn(
						"-ml-5 size-3 transition-transform duration-200 motion-reduce:transition-none",
						expanded && "rotate-90",
					)}
				/>
				<span className="flex-1">
					<Trans>Needs attention</Trans>
				</span>
				<span className="text-xs tabular-nums">
					{items.length}
					{items.length === 50 ? "+" : ""}
				</span>
			</button>
			{expanded &&
				items.slice(0, limit).map((item) => {
					const isActive = matchesActiveChat(activeChatIds, {
						sessionId: item.sessionId,
					});
					const code = item.code ?? extractAttentionCode(item.title);
					return (
						<button
							key={item.sessionId}
							type="button"
							aria-current={isActive ? "true" : undefined}
							onClick={() =>
								void openChatSession({
									scopeId: item.workspaceId,
									sessionId: item.sessionId,
								})
							}
							className={cn(
								"group flex h-[30px] w-full items-center gap-1.5 rounded-md pl-1 pr-2.5 text-left text-sm font-normal text-foreground/80 transition-colors hover:bg-fill-hover hover:text-foreground",
								isActive && "bg-primary/10 font-medium text-foreground",
							)}
						>
							<span className="flex size-3.5 shrink-0 items-center justify-center">
								<span
									className={cn(
										"block rounded-full",
										item.status === "waiting" &&
											"size-2 rounded-full border-[1.3px] border-amber-500 bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)] text-amber-500",
										item.status === "unread" && "size-[5px] bg-violet-500",
										item.status === "running" &&
											"size-[6px] border-[1.2px] border-blue-500",
									)}
								/>
							</span>
							<span className="min-w-0 flex-1 truncate">{item.title}</span>
							{code && (
								<span className="shrink-0 text-xs text-muted-foreground tabular-nums">
									{code}
								</span>
							)}
						</button>
					);
				})}
			{expanded && items.length > limit && (
				<button
					type="button"
					className="sidebar-command w-full text-muted-foreground"
					onClick={() => setLimit((count) => count + 10)}
				>
					<Trans>Show more</Trans>
				</button>
			)}
		</section>
	);
}
