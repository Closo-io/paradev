import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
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
import { Textarea } from "@superset/ui/textarea";
import { LuRefreshCw, LuWandSparkles } from "react-icons/lu";
import { VscLoading } from "react-icons/vsc";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import type { ShipActions } from "../../hooks/useShipActions";

interface CreatePrFormProps {
	actions: ShipActions;
}

export function CreatePrForm({ actions }: CreatePrFormProps) {
	const { t } = useLingui();
	const policy = actions.opPolicy;
	const showOpenProject = Boolean(
		policy &&
			(policy.requireTaskLink || policy.requireTaskComment || policy.baseUrl),
	);
	const tasks = cloudTrpc.openProject.listTasks.useQuery(
		{ status: "open", pageSize: 50 },
		{ enabled: showOpenProject && Boolean(policy?.requireTaskLink) },
	);

	return (
		<div className="flex flex-col gap-2">
			<Input
				autoFocus
				value={actions.prTitle}
				onChange={(e) => actions.editPrTitle(e.target.value)}
				placeholder={t({
					message: "Pull request title",
				})}
				className="h-8 text-xs"
			/>
			{showOpenProject && policy?.requireTaskLink && (
				<Select
					value={
						actions.activeOpTaskId ? String(actions.activeOpTaskId) : undefined
					}
					onValueChange={(value) => actions.setSelectedOpTaskId(Number(value))}
				>
					<SelectTrigger size="sm" className="h-8 w-full text-xs">
						<SelectValue
							placeholder={t({ message: "Link an OpenProject task…" })}
						/>
					</SelectTrigger>
					<SelectContent>
						{(tasks.data?.items ?? []).map((task) => (
							<SelectItem key={task.id} value={String(task.id)}>
								{task.key} · {task.subject}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			)}
			<Textarea
				value={actions.prBody}
				onChange={(e) => actions.setPrBody(e.target.value)}
				placeholder={t({
					message: "Description (optional)",
				})}
				className="min-h-20 text-xs"
			/>

			{showOpenProject &&
				(policy?.requireTaskComment || actions.activeOpTaskId) && (
					<div className="flex flex-col gap-2 rounded-md border border-primary/30 bg-primary/5 p-3">
						<div className="flex items-center justify-between gap-2">
							<span className="text-xs font-medium text-foreground">
								{actions.activeOpTaskId ? (
									t({
										message: `OpenProject comment #${actions.activeOpTaskId}`,
									})
								) : (
									<Trans>OpenProject comment</Trans>
								)}
							</span>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								className="h-6 gap-1 px-1.5 text-xs"
								disabled={
									!actions.activeOpTaskId || actions.isDraftingOpComment
								}
								title={t({ message: "Generate a draft (not sent yet)" })}
								onClick={() => void actions.draftOpComment()}
							>
								{actions.isDraftingOpComment ? (
									<SpinningIcon
										icon={LuRefreshCw}
										className="size-3.5 animate-spin"
									/>
								) : (
									<LuWandSparkles className="size-3.5" />
								)}
								<Trans>Generate</Trans>
							</Button>
						</div>
						<Textarea
							value={actions.opComment}
							onChange={(e) => actions.setOpComment(e.target.value)}
							placeholder={t({
								message:
									"Review or generate a short summary to post on the work package after creating the PR.",
							})}
							className="min-h-16 bg-background text-xs"
						/>
					</div>
				)}

			<div className="flex items-center justify-between">
				<Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
					<Checkbox
						checked={actions.prDraft}
						onCheckedChange={(v) => actions.setPrDraft(v === true)}
					/>
					<Trans>Draft</Trans>
				</Label>
				<button
					type="button"
					onClick={() => void actions.createPr()}
					disabled={
						!actions.prTitle.trim() ||
						!actions.hasCommitsAhead ||
						actions.isShipping
					}
					className="flex h-7 items-center justify-center gap-1.5 rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
				>
					{actions.isShipping && (
						<SpinningIcon icon={VscLoading} className="size-3.5 animate-spin" />
					)}
					{policy?.requireTaskComment ? (
						<Trans>Send</Trans>
					) : (
						<Trans>Create pull request</Trans>
					)}
				</button>
			</div>
		</div>
	);
}
