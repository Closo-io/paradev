import { Trans, useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import { Button } from "@superset/ui/button";
import { MessageSquareDashed, RotateCw, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { StoredChatTranscript } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/StoredChatTranscript";

export function hasMeaningfulChatHistory(
	snapshot: SessionSnapshot | null | undefined,
): snapshot is SessionSnapshot {
	if (!snapshot) return false;
	for (const stored of snapshot.items.values()) {
		const item = stored.item;
		switch (item.kind) {
			case "user_message":
				if ("discarded" in item && item.discarded) continue;
				if (
					Array.isArray(item.content) &&
					item.content.some(
						(part) =>
							typeof part !== "object" ||
							part === null ||
							!("text" in part) ||
							typeof part.text !== "string" ||
							part.text.trim().length > 0,
					)
				) {
					return true;
				}
				break;
			case "agent_message":
			case "reasoning":
				if (
					"text" in item &&
					typeof item.text === "string" &&
					item.text.trim().length > 0
				) {
					return true;
				}
				break;
			case "notice":
				if (
					(!("noticeKind" in item) || item.noticeKind !== "config_change") &&
					"text" in item &&
					typeof item.text === "string" &&
					Boolean(item.text.trim())
				) {
					return true;
				}
				break;
			default:
				return true;
		}
	}
	return false;
}

export function ChatHistoryState({
	snapshot,
	lost,
	chatId,
	pending,
	onRetry,
	onNewChat,
	onStart,
}: {
	snapshot: SessionSnapshot | null | undefined;
	lost: boolean;
	chatId: string;
	pending?: readonly UserContentPrompt[];
	onRetry: () => void;
	onNewChat: () => void;
	onStart?: () => void;
}): ReactNode {
	const { t } = useLingui();

	if (lost) {
		return (
			<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
				<span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
					<TriangleAlert className="size-5" aria-hidden="true" />
				</span>
				<div className="flex max-w-sm flex-col gap-1">
					<h2 className="text-sm font-medium text-foreground">
						<Trans>Could not load chat history</Trans>
					</h2>
					<p className="text-xs text-muted-foreground">
						<Trans>
							The saved transcript could not be read. Try again or start a new
							chat.
						</Trans>
					</p>
				</div>
				<div className="flex items-center gap-2">
					<Button size="sm" variant="outline" onClick={onRetry}>
						<RotateCw className="size-3.5" aria-hidden="true" />
						<Trans>Retry</Trans>
					</Button>
					<Button size="sm" variant="secondary" onClick={onNewChat}>
						<Trans>New chat</Trans>
					</Button>
				</div>
			</div>
		);
	}

	if (snapshot === undefined) {
		return (
			<output
				aria-label={t({ message: "Loading chat history…" })}
				className="flex min-h-0 flex-1 flex-col gap-6 px-6 py-8"
			>
				<div className="h-3.5 w-1/2 animate-pulse self-end rounded bg-muted motion-reduce:animate-none" />
				<div className="flex flex-col gap-2">
					<div className="h-3.5 w-3/4 animate-pulse rounded bg-muted motion-reduce:animate-none" />
					<div className="h-3.5 w-5/6 animate-pulse rounded bg-muted/70 motion-reduce:animate-none" />
				</div>
			</output>
		);
	}

	if (!hasMeaningfulChatHistory(snapshot)) {
		return (
			<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
				<span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
					<MessageSquareDashed className="size-5" aria-hidden="true" />
				</span>
				<div className="flex max-w-sm flex-col gap-1">
					<h2 className="text-sm font-medium text-foreground">
						<Trans>No messages in this chat yet</Trans>
					</h2>
					<p className="text-xs text-muted-foreground">
						<Trans>
							There is no saved history here. Write a message below and the
							agent will start from a clean slate.
						</Trans>
					</p>
				</div>
				{onStart && (
					<Button size="sm" onClick={onStart}>
						<Trans>Write a message</Trans>
					</Button>
				)}
			</div>
		);
	}

	return (
		<StoredChatTranscript
			chatId={chatId}
			pending={pending ?? []}
			snapshot={snapshot}
		/>
	);
}

type UserContentPrompt = React.ComponentProps<
	typeof StoredChatTranscript
>["pending"][number];
