import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { useState } from "react";
import { useSessionOpenErrorStore } from "./session-open-error-store";

export function SessionOpenErrorDialog() {
	const isOpen = useSessionOpenErrorStore((s) => s.isOpen);
	const error = useSessionOpenErrorStore((s) => s.error);
	const close = useSessionOpenErrorStore((s) => s.close);
	const [isRetrying, setIsRetrying] = useState(false);

	const handleRetry = async () => {
		if (!error?.retry) return;
		setIsRetrying(true);
		try {
			await error.retry();
			if (useSessionOpenErrorStore.getState().error === error) close();
		} finally {
			setIsRetrying(false);
		}
	};

	return (
		<Dialog
			open={isOpen}
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>
						<Trans>Failed to open session</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>
							The session could not be opened. Check the error details and try
							again.
						</Trans>
					</DialogDescription>
				</DialogHeader>
				{error && (
					<div className="space-y-2 rounded-md border bg-muted/40 p-3 text-xs">
						<div className="flex items-center gap-2">
							<span className="text-muted-foreground">
								<Trans>Error code</Trans>
							</span>
							<code className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-destructive">
								{error.code}
							</code>
						</div>
						{error.sessionId && (
							<div className="flex gap-2">
								<span className="shrink-0 text-muted-foreground">
									<Trans>Session ID</Trans>
								</span>
								<code className="min-w-0 break-all font-mono text-[11px] select-text">
									{error.sessionId}
								</code>
							</div>
						)}
						{error.workspaceId && (
							<div className="flex gap-2">
								<span className="shrink-0 text-muted-foreground">
									<Trans>Workspace</Trans>
								</span>
								<code className="min-w-0 break-all font-mono text-[11px] select-text">
									{error.workspaceId}
								</code>
							</div>
						)}
						<p className="whitespace-pre-wrap break-words text-muted-foreground select-text">
							{error.message}
						</p>
					</div>
				)}
				<DialogFooter>
					<Button variant="outline" onClick={close} disabled={isRetrying}>
						<Trans>Close</Trans>
					</Button>
					{error?.retry && (
						<Button onClick={() => void handleRetry()} disabled={isRetrying}>
							<Trans>Retry</Trans>
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
