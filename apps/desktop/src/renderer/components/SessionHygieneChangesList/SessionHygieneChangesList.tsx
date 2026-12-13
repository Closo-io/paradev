import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { formatRelativeTime } from "@superset/i18n/format";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { Archive, FolderInput, Pencil, Undo2 } from "lucide-react";
import {
	formatHygieneReason,
	useSessionHygieneActions,
} from "renderer/hooks/useSessionHygiene";

export type HygieneChangeItem = {
	id: string;
	sessionId: string;
	sessionTitleSnapshot: string | null;
	action: "rename" | "reparent" | "archive" | "unarchive";
	reason: string;
	reasonCode?: string | null;
	reasonParamsJson?: string | null;
	beforeJson: string;
	afterJson: string;
	undoneAt: number | null;
};

export type HygieneChangeSet = {
	id: string;
	projectId: string;
	actor: "lead" | "automation" | "user";
	summary: string;
	createdAt: number;
	undoneAt: number | null;
	items: HygieneChangeItem[];
};

function actionLabel(action: HygieneChangeItem["action"]): string {
	switch (action) {
		case "rename":
			return "Rename";
		case "reparent":
			return "Move";
		case "archive":
			return "Archive";
		case "unarchive":
			return "Restore";
	}
}

function ActionIcon({ action }: { action: HygieneChangeItem["action"] }) {
	const Icon =
		action === "rename"
			? Pencil
			: action === "reparent"
				? FolderInput
				: Archive;
	return <Icon className="size-3.5 shrink-0 text-muted-foreground" />;
}

export function SessionHygieneChangesList({
	changeSet,
	compact = false,
}: {
	changeSet: HygieneChangeSet;
	compact?: boolean;
}) {
	const { t } = useLingui();
	const { undoItem, undoSet } = useSessionHygieneActions(changeSet.projectId);
	const pendingCount = changeSet.items.filter(
		(item) => item.undoneAt === null,
	).length;

	const runUndoItem = async (itemId: string) => {
		try {
			await undoItem.mutateAsync(itemId);
		} catch (error) {
			toast.error(t({ message: "Could not undo session change" }), {
				description: errorMessage(error),
			});
		}
	};
	const runUndoSet = async () => {
		try {
			const result = await undoSet.mutateAsync(changeSet.id);
			if (result.conflicts.length > 0) {
				toast.error(t({ message: "Some changes could not be undone" }), {
					description: result.conflicts[0]?.message,
				});
			}
		} catch (error) {
			toast.error(t({ message: "Could not undo session change" }), {
				description: errorMessage(error),
			});
		}
	};

	return (
		<div className={cn("flex flex-col", compact ? "gap-1" : "gap-1.5")}>
			{changeSet.items.map((item) => (
				<div
					key={item.id}
					className={cn(
						"flex items-start gap-2 rounded-md border border-border/50 bg-muted/20 px-2.5 py-1.5 text-xs",
						item.undoneAt !== null && "opacity-55",
					)}
				>
					<span className="mt-0.5">
						<ActionIcon action={item.action} />
					</span>
					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-center gap-1.5">
							<span className="font-medium text-foreground">
								{actionLabel(item.action)}
							</span>
							<span className="truncate text-foreground/80">
								{item.sessionTitleSnapshot ?? item.sessionId}
							</span>
							{item.undoneAt !== null ? (
								<Badge variant="outline" className="text-[10px]">
									<Trans>Undone</Trans>
								</Badge>
							) : null}
						</div>
						<p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
							{formatHygieneReason(item)}
						</p>
					</div>
					{item.undoneAt === null ? (
						<Button
							disabled={undoItem.isPending || undoSet.isPending}
							onClick={() => void runUndoItem(item.id)}
							size="xs"
							variant="ghost"
						>
							<Undo2 className="size-3" />
							<Trans>Undo</Trans>
						</Button>
					) : null}
				</div>
			))}
			{pendingCount > 1 ? (
				<div className="flex justify-end">
					<Button
						disabled={undoSet.isPending || undoItem.isPending}
						onClick={() => void runUndoSet()}
						size="xs"
						variant="outline"
					>
						<Undo2 className="size-3" />
						<Trans>Undo all ({pendingCount})</Trans>
					</Button>
				</div>
			) : null}
			{!compact && changeSet.createdAt > 0 ? (
				<div className="text-[10px] text-muted-foreground/70">
					{formatRelativeTime(changeSet.createdAt)}
				</div>
			) : null}
		</div>
	);
}
