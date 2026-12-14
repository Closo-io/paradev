"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import {
	DESKTOP_DOWNLOAD_LINKS,
	DESKTOP_RELEASES_URL,
} from "@superset/shared/app-identity";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { Download, ExternalLink, MonitorDown } from "lucide-react";

export function DownloadClientMenu({
	variant = "sidebar",
}: {
	variant?: "sidebar" | "icon" | "footer";
}) {
	const { t } = useLingui();
	const trigger =
		variant === "icon" ? (
			<Button
				variant="ghost"
				size="icon-sm"
				className="ml-auto"
				aria-label={t({ message: "Download client" })}
			>
				<MonitorDown className="size-4" />
			</Button>
		) : variant === "footer" ? (
			<button
				type="button"
				className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
			>
				<Download className="size-3.5" />
				<Trans>Download desktop client</Trans>
			</button>
		) : (
			<button
				type="button"
				className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
			>
				<MonitorDown className="size-4 shrink-0" />
				<span className="flex-1 truncate text-left">
					<Trans>Download client</Trans>
				</span>
				<ExternalLink className="size-3 shrink-0 opacity-60" />
			</button>
		);

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
			<DropdownMenuContent
				align={variant === "footer" ? "center" : "start"}
				side={variant === "sidebar" ? "top" : "bottom"}
				className={cn("min-w-56", variant === "sidebar" && "mb-1")}
			>
				<DropdownMenuItem asChild className="cursor-pointer">
					<a
						href={DESKTOP_DOWNLOAD_LINKS.macArm64}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Trans>macOS (Apple Silicon)</Trans>
					</a>
				</DropdownMenuItem>
				<DropdownMenuItem asChild className="cursor-pointer">
					<a
						href={DESKTOP_DOWNLOAD_LINKS.macX64}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Trans>macOS (Intel)</Trans>
					</a>
				</DropdownMenuItem>
				<DropdownMenuItem asChild className="cursor-pointer">
					<a
						href={DESKTOP_DOWNLOAD_LINKS.windowsX64}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Trans>Windows (x64)</Trans>
					</a>
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem asChild className="cursor-pointer gap-2">
					<a
						href={DESKTOP_RELEASES_URL}
						target="_blank"
						rel="noopener noreferrer"
					>
						<ExternalLink className="size-4" />
						<Trans>All versions / Release notes</Trans>
					</a>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
