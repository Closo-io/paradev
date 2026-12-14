import { Trans, useLingui } from "@lingui/react/macro";
import { DESKTOP_DOWNLOAD_LINKS } from "@superset/shared/app-identity";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { FaApple, FaWindows } from "react-icons/fa";
import { electronTrpc } from "renderer/lib/electron-trpc";

export function DownloadClientCard() {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const soonTitle = t({ message: "Windows build is coming soon" });

	return (
		<div className="flex items-center justify-between gap-6 rounded-lg border border-border p-4">
			<div className="min-w-0 flex-1 space-y-0.5">
				<div className="text-sm font-medium">
					<Trans>Download desktop client</Trans>
				</div>
				<div className="text-xs text-muted-foreground">
					<Trans>Get the latest Paradev desktop app for your computer.</Trans>
				</div>
			</div>
			<div className="flex shrink-0 items-center gap-2">
				<Button
					variant="outline"
					size="sm"
					className="gap-2"
					disabled={openUrl.isPending}
					onClick={() => openUrl.mutate(DESKTOP_DOWNLOAD_LINKS.macArm64)}
				>
					<FaApple className="size-4" />
					<Trans>Download for macOS</Trans>
				</Button>
				<Button
					variant="outline"
					size="sm"
					className="gap-2"
					disabled
					title={soonTitle}
				>
					<FaWindows className="size-4" />
					<Trans>Download for Windows</Trans>
					<Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
						<Trans>Soon</Trans>
					</Badge>
				</Button>
			</div>
		</div>
	);
}
