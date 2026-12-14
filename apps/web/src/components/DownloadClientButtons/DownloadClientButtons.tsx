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
	variant?: "sidebar" | "icon" | "footer" | "auth";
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
				"gap-2",
				variant === "sidebar" && "flex flex-col pb-1.5",
				variant === "footer" && "flex flex-wrap items-center justify-center",
				variant === "auth" && "grid w-full grid-cols-2",
			)}
		>
			<Button
				asChild
				variant="outline"
				size="sm"
				className={cn(
					"gap-2 whitespace-nowrap",
					variant === "sidebar" && "w-full min-w-0 justify-start",
					variant === "auth" && "w-full min-w-0 justify-center px-2 text-xs",
				)}
			>
				<a
					href={DESKTOP_DOWNLOAD_LINKS.macArm64}
					target="_blank"
					rel="noopener noreferrer"
				>
					<FaApple className="size-4 shrink-0" />
					<span className="min-w-0 truncate">
						{variant === "sidebar" || variant === "auth" ? (
							<Trans>macOS</Trans>
						) : (
							<Trans>Download for macOS</Trans>
						)}
					</span>
				</a>
			</Button>
			<Button
				variant="outline"
				size="sm"
				disabled
				title={soonTitle}
				className={cn(
					"gap-2 whitespace-nowrap",
					variant === "sidebar" && "w-full min-w-0 justify-start",
					variant === "auth" && "w-full min-w-0 justify-center px-2 text-xs",
				)}
			>
				<FaWindows className="size-4 shrink-0" />
				<span className="min-w-0 truncate">
					{variant === "sidebar" || variant === "auth" ? (
						<Trans>Windows</Trans>
					) : (
						<Trans>Download for Windows</Trans>
					)}
				</span>
				<Badge
					variant="secondary"
					className={cn(
						"shrink-0 px-1.5 py-0 text-[10px]",
						variant === "sidebar" && "ml-auto",
						variant === "auth" && "px-1 text-[9px]",
					)}
				>
					<Trans>Soon</Trans>
				</Badge>
			</Button>
		</div>
	);
}
