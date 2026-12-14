import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Textarea } from "@superset/ui/textarea";
import { useMemo, useState } from "react";
import { HiOutlineChatBubbleLeftRight } from "react-icons/hi2";
import { LuRefreshCw } from "react-icons/lu";
import { MarkdownEditor } from "renderer/components/MarkdownEditor";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useOpenProjectTaskActions } from "../../../../hooks/useOpenProjectTaskActions";

interface OpenProjectTaskActivitiesProps {
	taskId: number;
}

export function OpenProjectTaskActivities({
	taskId,
}: OpenProjectTaskActivitiesProps) {
	const { t } = useLingui();
	const { formatDateTime } = useFormat();
	const { addComment, isCommenting } = useOpenProjectTaskActions();
	const [comment, setComment] = useState("");

	const activities = cloudTrpc.openProject.listActivities.useInfiniteQuery(
		{ id: taskId, pageSize: 30 },
		{
			getNextPageParam: (lastPage, allPages) =>
				lastPage.hasMore ? allPages.length + 1 : undefined,
			staleTime: 15_000,
			retry: false,
		},
	);

	const items = useMemo(
		() => activities.data?.pages.flatMap((page) => page.items) ?? [],
		[activities.data],
	);
	const total = activities.data?.pages[0]?.total ?? 0;

	return (
		<section className="space-y-4">
			<div className="flex items-center gap-2">
				<HiOutlineChatBubbleLeftRight className="size-4 text-muted-foreground" />
				<h2 className="text-sm font-semibold">
					<Trans>Activity & comments</Trans>
				</h2>
				{activities.data && (
					<span className="text-xs text-muted-foreground tabular-nums">
						{total}
					</span>
				)}
			</div>

			<form
				className="space-y-2 rounded-md border border-border/60 p-3"
				onSubmit={async (event) => {
					event.preventDefault();
					const raw = comment.trim();
					if (!raw || isCommenting) return;
					await addComment(taskId, raw);
					setComment("");
				}}
			>
				<Textarea
					value={comment}
					onChange={(event) => setComment(event.target.value)}
					placeholder={t({ message: "Write a comment in OpenProject…" })}
					rows={3}
					className="resize-none text-sm"
				/>
				<div className="flex justify-end">
					<Button
						type="submit"
						size="sm"
						disabled={!comment.trim() || isCommenting}
					>
						{isCommenting ? (
							<Trans>Posting…</Trans>
						) : (
							<Trans>Add comment</Trans>
						)}
					</Button>
				</div>
			</form>

			{activities.isLoading ? (
				<div className="flex justify-center py-6">
					<SpinningIcon
						icon={LuRefreshCw}
						className="size-4 animate-spin motion-reduce:animate-none"
					/>
				</div>
			) : activities.error ? (
				<div className="flex items-center gap-3 text-sm text-destructive">
					<span>{activities.error.message}</span>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void activities.refetch()}
					>
						<Trans>Try again</Trans>
					</Button>
				</div>
			) : items.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					<Trans>No activity yet.</Trans>
				</p>
			) : (
				<div className="space-y-4">
					{items.map((activity) => (
						<div key={activity.id} className="flex items-start gap-3">
							<Avatar
								size="xs"
								fullName={activity.user?.name}
								className="mt-0.5 rounded-full"
							/>
							<div className="min-w-0 flex-1 space-y-1">
								<div className="flex flex-wrap items-center gap-2 text-xs">
									<span className="font-medium">
										{activity.user?.name ?? t({ message: "System" })}
									</span>
									{activity.createdAt && (
										<span className="text-muted-foreground">
											{formatDateTime(new Date(activity.createdAt))}
										</span>
									)}
								</div>
								{activity.comment && (
									<div className="rounded-md bg-muted/30 px-3 py-2">
										<MarkdownEditor
											content={activity.comment}
											editable={false}
										/>
									</div>
								)}
								{activity.details.map((detail, index) => (
									<div
										key={`${activity.id}-${index}`}
										className="text-xs text-muted-foreground"
									>
										{detail}
									</div>
								))}
							</div>
						</div>
					))}
					{activities.hasNextPage && (
						<Button
							variant="ghost"
							size="sm"
							className="w-full text-xs"
							disabled={activities.isFetchingNextPage}
							onClick={() => void activities.fetchNextPage()}
						>
							{activities.isFetchingNextPage ? (
								<Trans>Loading…</Trans>
							) : (
								<Trans>Load older activity</Trans>
							)}
						</Button>
					)}
				</div>
			)}
		</section>
	);
}
