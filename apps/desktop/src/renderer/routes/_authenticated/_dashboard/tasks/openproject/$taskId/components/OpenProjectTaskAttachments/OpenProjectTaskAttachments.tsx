import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useState } from "react";
import { HiOutlinePaperClip } from "react-icons/hi2";
import { LuDownload, LuRefreshCw } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { OpenProjectTaskPageButton } from "../../../../components/OpenProjectTaskPageButton";
import type { OpenProjectTask } from "../../../../utils/openProjectTypes";

interface OpenProjectTaskAttachmentsProps {
	task: OpenProjectTask;
}

function base64ToBlob(base64: string, contentType: string): Blob {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return new Blob([bytes], { type: contentType });
}

export function OpenProjectTaskAttachments({
	task,
}: OpenProjectTaskAttachmentsProps) {
	const { t } = useLingui();
	const { formatDate, formatNumber } = useFormat();
	const utils = cloudTrpc.useUtils();
	const [downloadingId, setDownloadingId] = useState<number | null>(null);

	const attachments = cloudTrpc.openProject.listAttachments.useQuery(
		{ id: task.id },
		{ staleTime: 30_000, retry: false },
	);

	const handleDownload = async (attachmentId: number, fileName: string) => {
		setDownloadingId(attachmentId);
		try {
			const content = await utils.openProject.getAttachmentContent.fetch({
				id: attachmentId,
			});
			const blob = base64ToBlob(content.base64, content.contentType);
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = content.fileName || fileName;
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			URL.revokeObjectURL(url);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: t({ message: "Failed to download attachment" }),
			);
		} finally {
			setDownloadingId(null);
		}
	};

	const items = attachments.data ?? [];

	return (
		<section className="space-y-3">
			<div className="flex items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<HiOutlinePaperClip className="size-4 text-muted-foreground" />
					<h2 className="text-sm font-semibold">
						<Trans>Documents & files</Trans>
					</h2>
					{items.length > 0 && (
						<span className="text-xs text-muted-foreground tabular-nums">
							{formatNumber(items.length)}
						</span>
					)}
				</div>
				<OpenProjectTaskPageButton task={task} size="xs" />
			</div>

			{attachments.isLoading ? (
				<div className="flex justify-center py-6">
					<SpinningIcon
						icon={LuRefreshCw}
						className="size-4 animate-spin motion-reduce:animate-none"
					/>
				</div>
			) : attachments.error ? (
				<div className="flex items-center gap-3 text-sm text-destructive">
					<span>{attachments.error.message}</span>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void attachments.refetch()}
					>
						<Trans>Try again</Trans>
					</Button>
				</div>
			) : items.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					<Trans>No files attached yet.</Trans>
				</p>
			) : (
				<div className="divide-y divide-border/50 rounded-md border border-border/60">
					{items.map((file) => (
						<div
							key={file.id}
							className="flex items-center gap-3 px-3 py-2.5 hover:bg-accent/30"
						>
							<HiOutlinePaperClip className="size-4 shrink-0 text-muted-foreground" />
							<div className="min-w-0 flex-1">
								<div className="truncate text-sm">{file.fileName}</div>
								<div className="text-xs text-muted-foreground">
									{file.fileSize != null &&
										`${formatNumber(Math.ceil(file.fileSize / 1024))} KB`}
									{file.createdAt &&
										` · ${formatDate(new Date(file.createdAt))}`}
								</div>
							</div>
							<Button
								variant="ghost"
								size="icon-xs"
								title={t({ message: "Download file" })}
								aria-label={t({ message: `Download ${file.fileName}` })}
								disabled={downloadingId !== null}
								onClick={() => void handleDownload(file.id, file.fileName)}
							>
								{downloadingId === file.id ? (
									<SpinningIcon
										icon={LuRefreshCw}
										className="size-3.5 animate-spin motion-reduce:animate-none"
									/>
								) : (
									<LuDownload className="size-3.5" />
								)}
							</Button>
						</div>
					))}
				</div>
			)}
		</section>
	);
}
