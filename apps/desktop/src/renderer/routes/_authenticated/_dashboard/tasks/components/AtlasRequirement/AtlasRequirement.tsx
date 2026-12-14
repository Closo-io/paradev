import { Trans, useLingui } from "@lingui/react/macro";
import {
	ATLAS_ORIGIN,
	atlasArticle,
	atlasComplete,
	isFeatureTask,
	linkedArticle,
	recordAtlasArticle,
	requiresAtlas,
	withAtlasChecklist,
} from "@superset/shared/open-project";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Map as MapIcon } from "lucide-react";
import { useState } from "react";
import { useOrganizationProfile } from "renderer/routes/_authenticated/_dashboard/hooks/useOrganizationProfile";
import { useOpenProjectTaskActions } from "../../hooks/useOpenProjectTaskActions";
import type { OpenProjectTask } from "../../utils/openProjectTypes";

export function AtlasRequirement({ task }: { task: OpenProjectTask }) {
	const { t } = useLingui();
	const { isUpdating, updateTask } = useOpenProjectTaskActions();
	const [value, setValue] = useState<string | null>(null);
	const { profile } = useOrganizationProfile();
	const embedded = profile?.tabs.some(
		(tab) =>
			tab.id === "atlas" &&
			tab.kind === "url" &&
			(tab.url === ATLAS_ORIGIN || tab.url === ATLAS_ORIGIN + "/"),
	);
	const current = linkedArticle(task.description);
	const input = value ?? current ?? "";
	const checked = atlasComplete(task.description);
	const required =
		requiresAtlas(task.description) ||
		isFeatureTask(task.type?.name, task.subject);
	const submit = async (text: string | null) => {
		if (!text || isUpdating) return;
		try {
			await updateTask(task, { description: text });
			setValue(null);
		} catch {
			/* The task mutation reports conflicts and keeps the draft. */
		}
	};
	if (!required)
		return !task.status.isClosed ? (
			<Button
				className="gap-1.5 text-muted-foreground"
				variant="ghost"
				size="sm"
				disabled={isUpdating}
				onClick={() => void submit(withAtlasChecklist(task.description))}
			>
				<MapIcon />
				<Trans>Add Atlas checklist</Trans>
			</Button>
		) : null;
	return (
		<section className="space-y-2.5 rounded-lg border border-border bg-card px-4 py-3">
			<div className="flex items-center justify-between gap-2">
				<h2 className="flex items-center gap-2 text-sm font-medium">
					{checked ? (
						<CheckCircle2 className="size-4 text-emerald-600" />
					) : (
						<MapIcon className="size-4 text-primary" />
					)}
					{"Atlas"}
				</h2>
				{embedded ? (
					<Link
						className="text-xs text-primary hover:underline"
						to="/org-tabs/$tabId"
						params={{ tabId: "atlas" }}
						search={current ? { article: current } : {}}
					>
						<Trans>Open</Trans>
					</Link>
				) : (
					<a
						className="text-xs text-primary hover:underline"
						href={current ?? ATLAS_ORIGIN}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Trans>Open in browser</Trans>
					</a>
				)}
			</div>
			{!checked && (
				<p className="text-sm text-muted-foreground">
					<Trans>
						Before closing, update Atlas with an example and link the article.
					</Trans>
				</p>
			)}
			<form
				className="flex flex-wrap items-center gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					void submit(recordAtlasArticle(task.description, input));
				}}
			>
				<Input
					type="url"
					aria-label={t({ message: "Atlas article URL" })}
					value={input}
					onChange={(e) => setValue(e.target.value)}
					className="h-8 min-w-40 flex-1 text-sm"
					placeholder={ATLAS_ORIGIN + "/#p-as-chat"}
					aria-invalid={!!input && !atlasArticle(input)}
				/>
				<Button
					disabled={
						isUpdating || !atlasArticle(input) || (checked && current === input)
					}
					size="sm"
					type="submit"
				>
					<Trans>Confirm update</Trans>
				</Button>
			</form>
		</section>
	);
}
