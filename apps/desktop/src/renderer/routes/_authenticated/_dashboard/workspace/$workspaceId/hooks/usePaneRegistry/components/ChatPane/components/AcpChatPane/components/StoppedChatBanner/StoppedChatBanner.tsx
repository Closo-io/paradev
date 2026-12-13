import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";

export type StoppedBannerKind =
	| "continued_in_terminal"
	| "user_stopped"
	| "host_restarted";

export function stoppedBannerKind(input: {
	continuedInTerminal: boolean;
	closedByUser?: boolean | null;
}): StoppedBannerKind {
	if (input.continuedInTerminal) return "continued_in_terminal";
	return input.closedByUser === true ? "user_stopped" : "host_restarted";
}

export function StoppedChatBanner({
	kind,
	detail,
	hasHistory = true,
	onNewChat,
	onResume,
}: {
	kind: StoppedBannerKind;
	detail?: string | null;
	hasHistory?: boolean;
	onNewChat: () => void;
	onResume: () => void;
}) {
	return (
		<div
			className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5"
			data-stopped-banner={kind}
		>
			<div className="min-w-0 text-xs text-muted-foreground">
				{kind === "continued_in_terminal" ? (
					<Trans>
						This chat continued in a terminal. History is read-only here.
					</Trans>
				) : !hasHistory ? (
					<Trans>
						No saved messages yet. Write the first message or click Start to
						begin the conversation.
					</Trans>
				) : kind === "user_stopped" ? (
					<Trans>This chat was stopped. You can read the full history.</Trans>
				) : (
					<Trans>
						The host was restarted. Your history is saved — send a message or
						click Continue to pick up where you left off.
					</Trans>
				)}
				{detail && kind !== "host_restarted" && hasHistory && (
					<div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground/60">
						{detail}
					</div>
				)}
			</div>
			<div className="flex shrink-0 gap-2">
				{kind !== "continued_in_terminal" && (
					<Button onClick={onNewChat} size="sm" variant="secondary">
						<Trans>New chat</Trans>
					</Button>
				)}
				{kind !== "continued_in_terminal" && (
					<Button onClick={onResume} size="sm">
						{!hasHistory ? (
							<Trans>Start</Trans>
						) : kind === "host_restarted" ? (
							<Trans>Continue</Trans>
						) : (
							<Trans>Resume</Trans>
						)}
					</Button>
				)}
			</div>
		</div>
	);
}
