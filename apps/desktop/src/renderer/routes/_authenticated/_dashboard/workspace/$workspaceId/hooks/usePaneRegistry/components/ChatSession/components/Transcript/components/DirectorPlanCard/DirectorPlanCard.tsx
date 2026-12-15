import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { Skeleton } from "@superset/ui/skeleton";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ListChecks, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import {
	getHostServiceClientByUrl,
	isHostServiceConnectionError,
} from "renderer/lib/host-service-client";
import { getCompanyDirectorClient } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useCompanyDirector";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export function DirectorPlanCard({
	planId,
	fallback,
}: {
	planId: string;
	fallback: ReactNode;
}) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const [busy, setBusy] = useState<"apply" | "dismiss" | "undo" | null>(null);

	const query = useQuery({
		queryKey: ["company-director-plan", activeHostUrl, planId],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getCompanyDirectorClient(
				getHostServiceClientByUrl(activeHostUrl),
			).getPlan.query({ planId });
		},
		enabled: Boolean(activeHostUrl),
		staleTime: 15_000,
		retry: (count, error) => isHostServiceConnectionError(error) && count < 2,
	});

	const refresh = async () => {
		await Promise.all([
			queryClient.invalidateQueries({
				queryKey: ["company-director-plan", activeHostUrl, planId],
			}),
			queryClient.invalidateQueries({
				queryKey: ["company-director-overview", activeHostUrl],
			}),
			queryClient.invalidateQueries({
				queryKey: ["session-projects", activeHostUrl],
			}),
			queryClient.invalidateQueries({
				queryKey: ["project-sessions", activeHostUrl],
			}),
		]);
	};

	const applyMutation = useMutation({
		mutationFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getCompanyDirectorClient(
				getHostServiceClientByUrl(activeHostUrl),
			).applyPlan.mutate({ planId });
		},
		onSuccess: async (result) => {
			await refresh();
			toast.success(t({ message: `Plan applied · ${result.applied} changes` }));
		},
		onError: (error) =>
			toast.error(errorMessage(error, t({ message: "Failed to apply plan" }))),
	});

	const dismissMutation = useMutation({
		mutationFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getCompanyDirectorClient(
				getHostServiceClientByUrl(activeHostUrl),
			).dismissPlan.mutate({ planId });
		},
		onSuccess: refresh,
		onError: (error) =>
			toast.error(
				errorMessage(error, t({ message: "Failed to dismiss plan" })),
			),
	});

	const undoMutation = useMutation({
		mutationFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getCompanyDirectorClient(
				getHostServiceClientByUrl(activeHostUrl),
			).undoPlan.mutate({ planId });
		},
		onSuccess: async (result) => {
			await refresh();
			if (result.ok) {
				toast.success(t({ message: "Plan undone" }));
			} else {
				toast.warning(
					t({
						message: `Undo finished with ${result.conflicts.length} conflicts`,
					}),
				);
			}
		},
		onError: (error) =>
			toast.error(errorMessage(error, t({ message: "Failed to undo plan" }))),
	});

	const runAction = async (
		action: "apply" | "dismiss" | "undo",
		fn: () => Promise<unknown>,
	) => {
		if (busy) return;
		setBusy(action);
		try {
			await fn();
		} finally {
			setBusy(null);
		}
	};

	if (query.isLoading) {
		return (
			<div className="my-2 rounded-lg border bg-muted/20 p-3">
				<Skeleton className="h-4 w-44" />
				<Skeleton className="mt-2 h-12 w-full" />
			</div>
		);
	}
	const plan = query.data;
	if (!plan || plan.status === "dismissed") return <>{fallback}</>;

	return (
		<div className="my-2 flex flex-col gap-2.5 rounded-lg border bg-card/60 p-3">
			<div className="flex items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
					<ListChecks className="size-4 shrink-0 text-muted-foreground" />
					<span className="truncate">{plan.title}</span>
				</div>
				<Badge variant="outline" className="shrink-0 text-xs font-normal">
					{plan.status === "applied" ? (
						<Trans>Applied</Trans>
					) : plan.status === "undone" ? (
						<Trans>Undone</Trans>
					) : (
						<Trans>Ready for review</Trans>
					)}
				</Badge>
			</div>
			{plan.summary && (
				<p className="text-xs leading-relaxed text-muted-foreground">
					{plan.summary}
				</p>
			)}
			{plan.operations.length > 0 && (
				<ol className="flex flex-col gap-1.5">
					{plan.operations.map((operation, index) => (
						<li key={`${plan.id}-${index}`} className="flex gap-2 text-xs">
							<span className="mt-0.5 shrink-0 font-mono text-xs text-muted-foreground">
								{index + 1}
							</span>
							<span className="min-w-0 text-foreground/85">
								<span>{operation.label}</span>
								{operation.detail && (
									<span className="block text-xs text-muted-foreground">
										{operation.detail}
									</span>
								)}
							</span>
						</li>
					))}
				</ol>
			)}
			{plan.status === "proposed" && (
				<div className="flex items-center justify-end gap-2 border-t border-border/50 pt-2.5">
					<Button
						variant="outline"
						size="sm"
						className="h-7 px-2.5 text-xs font-normal"
						disabled={busy !== null}
						onClick={() =>
							void runAction("dismiss", () => dismissMutation.mutateAsync())
						}
					>
						<Trans>Not now</Trans>
					</Button>
					<Button
						size="sm"
						className="h-7 px-3 text-xs font-normal"
						disabled={busy !== null}
						onClick={() =>
							void runAction("apply", () => applyMutation.mutateAsync())
						}
					>
						{busy === "apply" ? <Trans>Applying…</Trans> : <Trans>Apply</Trans>}
					</Button>
				</div>
			)}
			{plan.status === "applied" &&
				plan.operations.every(
					({ kind }) => kind === "move_sessions" || kind === "archive_sessions",
				) && (
					<div className="flex items-center justify-between border-t border-border/50 pt-2.5">
						<span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
							<Check className="size-3.5" />
							<Trans>Applied</Trans>
						</span>
						<Button
							variant="outline"
							size="sm"
							className="h-7 gap-1.5 px-2.5 text-xs font-normal"
							disabled={busy !== null}
							onClick={() =>
								void runAction("undo", () => undoMutation.mutateAsync())
							}
						>
							<Undo2 className="size-3" />
							{busy === "undo" ? <Trans>Undoing…</Trans> : <Trans>Undo</Trans>}
						</Button>
					</div>
				)}
		</div>
	);
}
