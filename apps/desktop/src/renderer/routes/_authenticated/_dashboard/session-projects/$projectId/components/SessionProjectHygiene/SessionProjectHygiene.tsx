import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { Skeleton } from "@superset/ui/skeleton";
import { toast } from "@superset/ui/sonner";
import { Textarea } from "@superset/ui/textarea";
import { ListChecks, RefreshCw, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { SessionHygieneChangesList } from "renderer/components/SessionHygieneChangesList";
import {
	formatHygieneReason,
	isUnsupportedHygieneHost,
	type SessionAuditProposal,
	type SessionRulesDraft,
	useSessionChanges,
	useSessionHygieneActions,
	useSessionRules,
} from "renderer/hooks/useSessionHygiene";

export function SessionProjectHygiene({ projectId }: { projectId: string }) {
	const { t } = useLingui();
	const rulesQuery = useSessionRules(projectId);
	const changesQuery = useSessionChanges(projectId, 5);
	const actions = useSessionHygieneActions(projectId);
	const [draft, setDraft] = useState<SessionRulesDraft | null>(null);
	const [proposals, setProposals] = useState<SessionAuditProposal[] | null>(
		null,
	);
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

	useEffect(() => {
		if (rulesQuery.data && !draft) {
			setDraft({
				businessPrefix: rulesQuery.data.businessPrefix,
				mapMarkdown: rulesQuery.data.mapMarkdown,
				customInstructions: rulesQuery.data.customInstructions,
				autoFixMode: rulesQuery.data.autoFixMode,
				auditIntervalMinutes: rulesQuery.data.auditIntervalMinutes,
			});
		}
	}, [rulesQuery.data, draft]);

	if (
		isUnsupportedHygieneHost(rulesQuery.error) ||
		isUnsupportedHygieneHost(changesQuery.error)
	) {
		return (
			<section className="flex flex-col gap-2 rounded-lg border bg-card p-4">
				<h2 className="flex items-center gap-2 text-sm font-semibold">
					<ListChecks className="size-4 text-muted-foreground" />
					<Trans>Session rules & hygiene</Trans>
				</h2>
				<p className="text-sm text-muted-foreground">
					<Trans>
						Update the host service to manage session rules and automatic
						cleanup.
					</Trans>
				</p>
			</section>
		);
	}

	const runAudit = async () => {
		try {
			const found = await actions.audit.mutateAsync();
			setProposals(found);
			setSelected(
				new Set(found.filter((p) => p.risk === "safe").map((p) => p.sessionId)),
			);
			if (found.length === 0) {
				toast.success(t({ message: "No session issues found" }));
			}
		} catch (error) {
			toast.error(t({ message: "Session audit failed" }), {
				description: errorMessage(error),
			});
		}
	};

	const applySelected = async () => {
		if (!proposals) return;
		const chosen = proposals.filter((p) => selected.has(p.sessionId));
		if (chosen.length === 0) return;
		try {
			await actions.applyFixes.mutateAsync(chosen);
			setProposals((current) =>
				current ? current.filter((p) => !selected.has(p.sessionId)) : current,
			);
			setSelected(new Set());
		} catch (error) {
			toast.error(t({ message: "Could not apply session fixes" }), {
				description: errorMessage(error),
			});
		}
	};

	const saveDraft = async () => {
		if (!draft) return;
		try {
			await actions.saveRules.mutateAsync(draft);
			toast.success(t({ message: "Session rules saved" }));
		} catch (error) {
			toast.error(t({ message: "Could not save session rules" }), {
				description: errorMessage(error),
			});
		}
	};

	const sets = changesQuery.data ?? [];

	return (
		<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
			<div className="flex items-center justify-between gap-2">
				<h2 className="flex items-center gap-2 text-sm font-semibold">
					<ListChecks className="size-4 text-muted-foreground" />
					<Trans>Session rules & hygiene</Trans>
				</h2>
				<Button
					disabled={actions.audit.isPending}
					onClick={() => void runAudit()}
					size="sm"
					variant="outline"
				>
					{actions.audit.isPending ? (
						<SpinningIcon icon={RefreshCw} className="size-3.5 animate-spin" />
					) : (
						<RefreshCw className="size-3.5" />
					)}
					<Trans>Check now</Trans>
				</Button>
			</div>

			{proposals && proposals.length > 0 ? (
				<div className="flex flex-col gap-2 rounded-md border bg-muted/20 p-2.5">
					<div className="flex items-center justify-between gap-2">
						<span className="text-xs font-medium">
							<Trans>Proposed fixes ({selected.size} selected)</Trans>
						</span>
						<Button
							disabled={selected.size === 0 || actions.applyFixes.isPending}
							onClick={() => void applySelected()}
							size="xs"
						>
							<Trans>Apply selected</Trans>
						</Button>
					</div>
					<ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
						{proposals.map((proposal) => {
							const id = `${proposal.sessionId}:${proposal.action}`;
							const checked = selected.has(proposal.sessionId);
							return (
								<li
									className="flex items-start gap-2 rounded-md px-1.5 py-1 text-xs"
									key={id}
								>
									<Checkbox
										checked={checked}
										className="mt-0.5"
										onCheckedChange={(next) => {
											setSelected((current) => {
												const updated = new Set(current);
												if (next === true) updated.add(proposal.sessionId);
												else updated.delete(proposal.sessionId);
												return updated;
											});
										}}
									/>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-1.5">
											<span className="font-medium">
												{proposal.suggestedTitle ??
													proposal.suggestedParentId ??
													proposal.currentTitle ??
													proposal.sessionId}
											</span>
											<Badge
												variant={
													proposal.risk === "safe" ? "secondary" : "outline"
												}
												className="text-[10px]"
											>
												{proposal.risk === "safe" ? (
													<Trans>Safe</Trans>
												) : (
													<Trans>Needs approval</Trans>
												)}
											</Badge>
										</div>
										<p className="text-[11px] text-muted-foreground">
											{formatHygieneReason(proposal)}
										</p>
									</div>
								</li>
							);
						})}
					</ul>
				</div>
			) : null}

			{rulesQuery.isLoading || !draft ? (
				<div className="flex flex-col gap-2">
					<Skeleton className="h-8 w-full" />
					<Skeleton className="h-20 w-full" />
					<Skeleton className="h-8 w-full" />
				</div>
			) : (
				<div className="flex flex-col gap-2.5">
					<div className="flex flex-col gap-1">
						<Label htmlFor="hygiene-prefix">
							<Trans>Business prefix</Trans>
						</Label>
						<Input
							id="hygiene-prefix"
							onChange={(event) =>
								setDraft({ ...draft, businessPrefix: event.target.value })
							}
							placeholder="closo"
							value={draft.businessPrefix}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<Label htmlFor="hygiene-map">
							<Trans>Top-level session map</Trans>
						</Label>
						<Textarea
							id="hygiene-map"
							onChange={(event) =>
								setDraft({ ...draft, mapMarkdown: event.target.value })
							}
							placeholder="- Infra: deploys, CI (repos: api)"
							rows={4}
							value={draft.mapMarkdown}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<Label htmlFor="hygiene-instructions">
							<Trans>Additional naming rules</Trans>
						</Label>
						<Textarea
							id="hygiene-instructions"
							onChange={(event) =>
								setDraft({ ...draft, customInstructions: event.target.value })
							}
							placeholder="Max 45 chars, no (fork) or v2"
							rows={2}
							value={draft.customInstructions}
						/>
					</div>
					<div className="grid grid-cols-2 gap-2">
						<div className="flex flex-col gap-1">
							<Label>
								<Trans>Auto-fix mode</Trans>
							</Label>
							<Select
								onValueChange={(value) =>
									setDraft({
										...draft,
										autoFixMode: value as SessionRulesDraft["autoFixMode"],
									})
								}
								value={draft.autoFixMode}
							>
								<SelectTrigger>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="off">
										<Trans>Off</Trans>
									</SelectItem>
									<SelectItem value="suggest">
										<Trans>Suggest only</Trans>
									</SelectItem>
									<SelectItem value="auto_safe">
										<Trans>Fix safe automatically</Trans>
									</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div className="flex flex-col gap-1">
							<Label htmlFor="hygiene-interval">
								<Trans>Check interval (min)</Trans>
							</Label>
							<Input
								id="hygiene-interval"
								min={0}
								onChange={(event) =>
									setDraft({
										...draft,
										auditIntervalMinutes: Number(event.target.value) || 0,
									})
								}
								type="number"
								value={draft.auditIntervalMinutes}
							/>
						</div>
					</div>
					<div>
						<Button
							disabled={actions.saveRules.isPending}
							onClick={() => void saveDraft()}
							size="sm"
							variant="secondary"
						>
							<Save className="size-3.5" />
							<Trans>Save rules</Trans>
						</Button>
					</div>
				</div>
			)}

			<div className="flex flex-col gap-2 border-t pt-3">
				<h3 className="text-xs font-medium text-muted-foreground">
					<Trans>Recent hygiene changes</Trans>
				</h3>
				{changesQuery.isLoading ? (
					<div className="flex flex-col gap-2">
						<Skeleton className="h-12 w-full" />
						<Skeleton className="h-12 w-full" />
					</div>
				) : sets.length === 0 ? (
					<p className="text-xs text-muted-foreground">
						<Trans>No session cleanups recorded yet.</Trans>
					</p>
				) : (
					sets.map((set) => (
						<div className="flex flex-col gap-1" key={set.id}>
							<div className="flex items-center justify-between gap-2 text-[11px]">
								<span className="truncate font-medium text-foreground/80">
									{set.summary}
								</span>
								<Badge variant="outline" className="shrink-0 text-[10px]">
									{set.actor === "automation" ? (
										<Trans>Automatic</Trans>
									) : set.actor === "lead" ? (
										<Trans>Project lead</Trans>
									) : (
										<Trans>Manual</Trans>
									)}
								</Badge>
							</div>
							<SessionHygieneChangesList changeSet={set} compact />
						</div>
					))
				)}
			</div>
		</section>
	);
}
