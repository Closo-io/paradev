"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { DESKTOP_DOWNLOAD_LINKS } from "@superset/shared/app-identity";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { FaApple, FaWindows } from "react-icons/fa";

export function DownloadClientButtons({
	variant = "sidebar",
}: {
	variant?: "sidebar" | "icon" | "footer";
}) {
	const { t } = useLingui();
	const soonTitle = t({ message: "Windows build is coming soon" });

	if (variant === "icon") {
		return (
			<div className="ml-auto flex items-center gap-1">
				<Button
					asChild
					variant="ghost"
					size="icon-sm"
					className="size-8"
					aria-label={t({ message: "Download for macOS" })}
				>
					<a
						href={DESKTOP_DOWNLOAD_LINKS.macArm64}
						target="_blank"
						rel="noopener noreferrer"
					>
						<FaApple className="size-4" />
					</a>
				</Button>
				<Button
					variant="ghost"
					size="icon-sm"
					className="size-8"
					disabled
					aria-label={soonTitle}
					title={soonTitle}
				>
					<FaWindows className="size-4" />
				</Button>
			</div>
		);
	}

	return (
		<div
			className={cn(
				"flex gap-2",
				variant === "sidebar"
					? "flex-col pb-1.5"
					: "flex-wrap items-center justify-center",
			)}
		>
			<Button
				asChild
				variant="outline"
				size="sm"
				className={cn("gap-2", variant === "sidebar" && "w-full justify-start")}
			>
				<a
					href={DESKTOP_DOWNLOAD_LINKS.macArm64}
					target="_blank"
					rel="noopener noreferrer"
				>
					<FaApple className="size-4 shrink-0" />
					<Trans>Download for macOS</Trans>
				</a>
			</Button>
			<Button
				variant="outline"
				size="sm"
				disabled
				title={soonTitle}
				className={cn("gap-2", variant === "sidebar" && "w-full justify-start")}
			>
				<FaWindows className="size-4 shrink-0" />
				<Trans>Download for Windows</Trans>
				<Badge
					variant="secondary"
					className={cn(
						"px-1.5 py-0 text-[10px]",
						variant === "sidebar" && "ml-auto",
					)}
				>
					<Trans>Soon</Trans>
				</Badge>
			</Button>
		</div>
	);
}
