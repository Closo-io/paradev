import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	applyPrTitleTemplate,
	extractOpenProjectTaskRef,
} from "@superset/shared/open-project";
import { toast } from "@superset/ui/sonner";
import { workspaceTrpc } from "@superset/workspace-client";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { pullRequestRefFromUrl } from "renderer/lib/github/pullRequestRef";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { usePullRequestPaneIntent } from "renderer/stores/pull-request-pane-intent";
import { useWorkspaceGitStatus } from "../../providers/WorkspaceGitStatusProvider";

interface UseShipActionsOptions {
	workspaceId: string;
	onRefresh: () => void;
	isPrFormOpen: boolean;
	onCommitted: () => void;
	onPrCreated: () => void;
	enabled?: boolean;
}

export type ShipActions = ReturnType<typeof useShipActions>;

export function useShipActions({
	workspaceId,
	onRefresh,
	isPrFormOpen,
	onCommitted,
	onPrCreated,
	enabled = true,
}: UseShipActionsOptions) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { workspace } = useWorkspace();
	const status = useWorkspaceGitStatus();
	const canCreatePr = workspace.type !== "session";

	const [commitMessage, setCommitMessage] = useState("");
	const [prTitle, setPrTitle] = useState("");
	const [prBody, setPrBody] = useState("");
	const [prDraft, setPrDraft] = useState(false);
	const [opComment, setOpComment] = useState("");
	const [selectedOpTaskId, setSelectedOpTaskId] = useState<number | null>(null);
	const [isDraftingOpComment, setIsDraftingOpComment] = useState(false);

	const opPolicy = cloudTrpc.openProject.getPrPolicy.useQuery(undefined, {
		enabled,
		staleTime: 5 * 60_000,
	});
	const branchTaskId = useMemo(
		() => extractOpenProjectTaskRef(workspace.branch)?.id ?? null,
		[workspace.branch],
	);
	const titleTaskId = extractOpenProjectTaskRef(prTitle)?.id ?? null;
	const activeOpTaskId = selectedOpTaskId ?? titleTaskId ?? branchTaskId;

	const baseBranchQuery = workspaceTrpc.git.getBaseBranch.useQuery(
		{ workspaceId },
		{ enabled: enabled && canCreatePr, staleTime: Number.POSITIVE_INFINITY },
	);
	const commitsQuery = workspaceTrpc.git.listCommits.useQuery(
		{
			workspaceId,
			baseBranch: baseBranchQuery.data?.baseBranch ?? undefined,
		},
		{
			enabled: enabled && canCreatePr && baseBranchQuery.isSuccess,
			refetchInterval: 10_000,
			refetchOnWindowFocus: true,
			staleTime: 10_000,
		},
	);
	const hasCommitsAhead =
		commitsQuery.data == null || commitsQuery.data.commits.length > 0;
	const latestSubject = commitsQuery.data?.commits[0]?.message ?? "";

	const commitMutation = workspaceTrpc.git.commit.useMutation({
		onSuccess: () => {
			toast.success(t({ message: "Committed" }));
			onCommitted();
			setCommitMessage("");
			void commitsQuery.refetch();
			onRefresh();
		},
		onError: (error) => {
			toast.error(
				t({
					message: `Commit failed: ${error.message}`,
				}),
			);
		},
	});

	const pushMutation = workspaceTrpc.git.push.useMutation({
		onSuccess: () => {
			toast.success(t({ message: "Pushed" }));
			onRefresh();
		},
		onError: (error) => {
			toast.error(
				t({
					message: `Push failed: ${error.message}`,
				}),
			);
		},
	});

	const flowPushMutation = workspaceTrpc.git.push.useMutation({
		onSuccess: () => onRefresh(),
	});
	const createPrMutation =
		workspaceTrpc.pullRequests.createForWorkspace.useMutation();

	const requireTaskLink = opPolicy.data?.requireTaskLink ?? false;
	const prTitleTemplate = opPolicy.data?.prTitleTemplate ?? null;
	const baseBranch = baseBranchQuery.data?.baseBranch ?? "main";
	const computeSeedTitle = useCallback(() => {
		const taskId =
			branchTaskId ?? extractOpenProjectTaskRef(latestSubject)?.id ?? null;
		if (requireTaskLink && prTitleTemplate && taskId) {
			return applyPrTitleTemplate(prTitleTemplate, {
				taskId,
				description: latestSubject,
				env: baseBranch,
			});
		}
		return latestSubject;
	}, [
		branchTaskId,
		latestSubject,
		requireTaskLink,
		prTitleTemplate,
		baseBranch,
	]);

	const prTitleTouchedRef = useRef(false);
	const seedPrTitle = () => setPrTitle((prev) => prev || computeSeedTitle());
	const editPrTitle = (value: string) => {
		prTitleTouchedRef.current = true;
		setPrTitle(value);
	};
	useEffect(() => {
		if (
			isPrFormOpen &&
			!prTitleTouchedRef.current &&
			prTitle === "" &&
			latestSubject
		) {
			setPrTitle(computeSeedTitle());
		}
	}, [isPrFormOpen, prTitle, latestSubject, computeSeedTitle]);

	const isShipping =
		pushMutation.isPending ||
		flowPushMutation.isPending ||
		createPrMutation.isPending;

	const changedPaths = useMemo(() => {
		const data = status.data;
		if (!data) return [];
		return [...new Set([...data.staged, ...data.unstaged].map((f) => f.path))];
	}, [status.data]);
	const defaultCommitMessage =
		changedPaths.length === 1
			? `Update ${changedPaths[0]?.split("/").pop()}`
			: changedPaths.length > 1
				? `Update ${changedPaths.length} files`
				: "Update";

	const commit = () => {
		if (commitMutation.isPending) return;
		const message = commitMessage.trim() || defaultCommitMessage;
		commitMutation.mutate({ workspaceId, message });
	};

	const push = () => pushMutation.mutate({ workspaceId });

	const draftOpComment = async () => {
		if (!activeOpTaskId || isDraftingOpComment) return;
		setIsDraftingOpComment(true);
		try {
			const draft = await apiTrpcClient.openProject.draftComment.query({
				taskId: activeOpTaskId,
				prTitle: prTitle.trim() || latestSubject || `OP-${activeOpTaskId}`,
				branch: workspace.branch,
				baseBranch: baseBranchQuery.data?.baseBranch ?? undefined,
				files: changedPaths,
				commits: commitsQuery.data?.commits.map((entry) => entry.message),
			});
			setOpComment(draft.text);
		} catch (error) {
			toast.error(errorMessage(error));
		} finally {
			setIsDraftingOpComment(false);
		}
	};

	const postOpComment = async (taskId: number, raw: string) => {
		await apiTrpcClient.openProject.addComment.mutate({ id: taskId, raw });
	};

	const retryOpComment = async (taskId: number, raw: string) => {
		try {
			await postOpComment(taskId, raw);
			setOpComment("");
			toast.success(t({ message: "OpenProject comment posted" }));
		} catch (error) {
			toast.error(t({ message: "Could not post OpenProject comment" }), {
				description: errorMessage(error),
			});
		}
	};

	const createPr = async () => {
		const title = prTitle.trim();
		if (!title || !hasCommitsAhead) return;
		if (opPolicy.data?.requireTaskLink && !activeOpTaskId) {
			toast.error(
				t({
					message:
						"Link an OpenProject task (OP-<id> or #<id>) in the title or select one below.",
				}),
			);
			return;
		}
		const comment = opComment.trim();
		if (opPolicy.data?.requireTaskComment && !comment) {
			toast.error(
				t({
					message: "Write an OpenProject comment before creating the PR.",
				}),
			);
			return;
		}
		const toastId = toast.loading(t({ message: "Pushing..." }));
		try {
			await flowPushMutation.mutateAsync({ workspaceId });
		} catch (error) {
			toast.error(
				t({
					message: `Push failed: ${error instanceof Error ? error.message : String(error)}`,
				}),
				{ id: toastId },
			);
			return;
		}
		toast.loading(
			t({
				message: "Creating PR...",
			}),
			{ id: toastId },
		);
		try {
			const created = await createPrMutation.mutateAsync({
				workspaceId,
				title,
				body: prBody.trim() || undefined,
				draft: prDraft,
				...(activeOpTaskId && comment ? { openProjectComment: comment } : {}),
			});
			const commentFailed =
				created.openProjectComment?.status === "failed" ||
				(activeOpTaskId != null &&
					Boolean(comment) &&
					created.openProjectComment == null &&
					(await postOpComment(activeOpTaskId, comment).then(
						() => false,
						() => true,
					)));
			const opTaskUrl =
				activeOpTaskId && opPolicy.data?.baseUrl
					? `${opPolicy.data.baseUrl}/work_packages/${activeOpTaskId}`
					: null;

			if (commentFailed && activeOpTaskId) {
				toast.warning(
					t({
						message: `PR #${created.number} created, but the OpenProject comment failed`,
					}),
					{
						id: toastId,
						action: {
							label: t({ message: "Retry comment" }),
							onClick: () => void retryOpComment(activeOpTaskId, comment),
						},
					},
				);
			} else {
				toast.success(
					t({
						message: `PR #${created.number} created`,
					}),
					{
						id: toastId,
						description: opTaskUrl ? (
							<div className="flex gap-3">
								<a
									href={created.url}
									target="_blank"
									rel="noopener noreferrer"
									className="underline underline-offset-2 transition-colors hover:text-foreground"
								>
									{t({ message: "PR URL" })}
								</a>
								<a
									href={opTaskUrl}
									target="_blank"
									rel="noopener noreferrer"
									className="underline underline-offset-2 transition-colors hover:text-foreground"
								>
									{t({ message: `OpenProject #${activeOpTaskId}` })}
								</a>
							</div>
						) : (
							<a
								href={created.url}
								target="_blank"
								rel="noopener noreferrer"
								className="underline underline-offset-2 transition-colors hover:text-foreground"
							>
								{t({ message: "PR URL" })}
							</a>
						),
						action: {
							label: t({
								message: "Open",
							}),
							onClick: () => {
								const ref = pullRequestRefFromUrl(created.url);
								if (!ref) {
									window.open(created.url, "_blank");
									return;
								}
								usePullRequestPaneIntent.getState().request({
									workspaceId,
									...ref,
								});
								void navigateToWorkspace(workspaceId, navigate);
							},
						},
					},
				);
			}
			onPrCreated();
			setPrTitle("");
			prTitleTouchedRef.current = false;
			setPrBody("");
			setPrDraft(false);
			setOpComment("");
			setSelectedOpTaskId(null);
			onRefresh();
		} catch (error) {
			toast.error(
				t({
					message: `Create PR failed: ${error instanceof Error ? error.message : String(error)}`,
				}),
				{ id: toastId },
			);
		}
	};

	return {
		canCreatePr,
		hasCommitsAhead,
		commitsLoaded: commitsQuery.isSuccess,
		commitMessage,
		setCommitMessage,
		defaultCommitMessage,
		prTitle,
		editPrTitle,
		seedPrTitle,
		prBody,
		setPrBody,
		prDraft,
		setPrDraft,
		commit,
		isCommitting: commitMutation.isPending,
		push,
		isPushing: pushMutation.isPending,
		createPr,
		isShipping,
		opPolicy: opPolicy.data ?? null,
		workspaceBranch: workspace.branch,
		activeOpTaskId,
		setSelectedOpTaskId,
		opComment,
		setOpComment,
		draftOpComment,
		isDraftingOpComment,
	};
}
