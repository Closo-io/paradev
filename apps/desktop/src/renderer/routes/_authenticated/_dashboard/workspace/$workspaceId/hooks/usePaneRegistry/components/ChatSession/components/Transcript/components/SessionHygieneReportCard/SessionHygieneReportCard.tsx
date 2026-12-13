import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { Skeleton } from "@superset/ui/skeleton";
import { ListChecks } from "lucide-react";
import type { ReactNode } from "react";
import { SessionHygieneChangesList } from "renderer/components/SessionHygieneChangesList";
import { useSessionChangeSet } from "renderer/hooks/useSessionHygiene";

export function SessionHygieneReportCard({
	changeSetId,
	fallback,
}: {
	changeSetId: string;
	fallback: ReactNode;
}) {
	const query = useSessionChangeSet(changeSetId);

	if (query.isLoading) {
		return (
			<div className="my-2 rounded-lg border bg-muted/20 p-3">
				<Skeleton className="h-4 w-40" />
				<Skeleton className="mt-2 h-10 w-full" />
			</div>
		);
	}
	const set = query.data;
	if (!set) return <>{fallback}</>;

	return (
		<div className="my-2 flex flex-col gap-2 rounded-lg border bg-muted/20 p-3">
			<div className="flex items-center justify-between gap-2">
				<div className="flex items-center gap-2 text-xs font-medium">
					<ListChecks className="size-4 text-muted-foreground" />
					<Trans>Session hygiene · {set.items.length} changes</Trans>
				</div>
				<Badge variant="outline" className="text-[10px]">
					{set.actor === "automation" ? (
						<Trans>Automatic</Trans>
					) : set.actor === "lead" ? (
						<Trans>Project lead</Trans>
					) : (
						<Trans>Manual</Trans>
					)}
				</Badge>
			</div>
			<SessionHygieneChangesList changeSet={set} />
		</div>
	);
}
