import { Trans, useLingui } from "@lingui/react/macro";
import type { Notice } from "@superset/chat/protocol";
import { formatDateTime } from "@superset/i18n/format";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@superset/ui/collapsible";
import { cn } from "@superset/ui/utils";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { DirectorPlanCard } from "../DirectorPlanCard";
import { SessionHygieneReportCard } from "../SessionHygieneReportCard";

export function NoticeRow({ item }: { item: Notice }) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	const transition = item.transition;
	const directorPlanId =
		typeof item.companyDirectorPlanId === "string"
			? item.companyDirectorPlanId
			: undefined;

	if (!transition) {
		const plain = (
			<div
				className={cn(
					"break-words text-xs",
					item.noticeKind === "error"
						? "text-destructive"
						: "text-muted-foreground",
				)}
			>
				{item.text ?? item.noticeKind}
			</div>
		);
		if (directorPlanId) {
			return <DirectorPlanCard planId={directorPlanId} fallback={plain} />;
		}
		if (item.changeSetId) {
			return (
				<SessionHygieneReportCard
					changeSetId={item.changeSetId}
					fallback={plain}
				/>
			);
		}
		return plain;
	}

	const fromLabel = transition.fromHarness;
	const toLabel = transition.toHarness;
	const label =
		item.text ??
		(transition.kind === "provider_switch"
			? t({
					message: `Provider changed: ${fromLabel} → ${toLabel}`,
				})
			: t({
					message: `Session resumed (${fromLabel} → ${toLabel})`,
				}));
	const nativeSessionId =
		transition.toHarnessSessionId ?? transition.fromHarnessSessionId;
	const messageCount = transition.context
		? (transition.context.match(/^(User|Assistant|Agent|Lead):/gm) ?? []).length
		: 0;

	return (
		<Collapsible className="py-2" onOpenChange={setOpen} open={open}>
			<div className="flex items-center gap-3">
				<div className="h-px flex-1 bg-border/60" />
				<CollapsibleTrigger
					aria-label={
						open
							? t({ message: "Collapse transition details" })
							: t({ message: "Expand transition details" })
					}
					className="group flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
				>
					<span className="truncate">{label}</span>
					{transition.context ? (
						<span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
							{messageCount > 0 ? (
								<Trans>Context restored · {messageCount} messages</Trans>
							) : (
								<Trans>Context restored</Trans>
							)}
						</span>
					) : null}
					<ChevronRight
						className={cn(
							"size-3 shrink-0 transition-transform",
							open && "rotate-90",
						)}
					/>
				</CollapsibleTrigger>
				<div className="h-px flex-1 bg-border/60" />
			</div>
			<CollapsibleContent>
				<div className="mx-auto mt-2 max-w-[85%] rounded-md border border-border/60 bg-muted/30 p-3 text-[11px]">
					<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-muted-foreground">
						<dt>
							<Trans>Session</Trans>
						</dt>
						<dd className="break-all font-mono text-foreground/80">
							{transition.toSessionId}
						</dd>
						{nativeSessionId ? (
							<>
								<dt>
									<Trans>Agent session</Trans>
								</dt>
								<dd className="break-all font-mono text-foreground/80">
									{nativeSessionId}
								</dd>
							</>
						) : null}
						{transition.cwd ? (
							<>
								<dt>
									<Trans>Directory</Trans>
								</dt>
								<dd className="break-all font-mono text-foreground/80">
									{transition.cwd}
								</dd>
							</>
						) : null}
						<dt>
							<Trans>Time</Trans>
						</dt>
						<dd className="text-foreground/80">
							{formatDateTime(transition.atMs)}
						</dd>
					</dl>
					{transition.context ? (
						<div className="mt-2 border-t border-border/50 pt-2">
							<div className="mb-1 font-medium text-muted-foreground">
								<Trans>Handed-over context</Trans>
							</div>
							<pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-sans text-foreground/70">
								{transition.context}
							</pre>
						</div>
					) : null}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}
