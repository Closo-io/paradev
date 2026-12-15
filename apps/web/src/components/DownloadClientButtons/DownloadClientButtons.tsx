"use client";

import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { ChevronDown } from "lucide-react";
import { FaApple } from "react-icons/fa";
import { macInstallers } from "./macInstallers";

export function DownloadClientButtons({
	variant = "sidebar",
}: {
	variant?: "sidebar" | "icon" | "footer" | "auth" | "home";
}) {
	const { t } = useLingui();
	const compact = variant === "icon";
	const label = t({ message: "Download for macOS" });
	if (variant === "home" || variant === "auth") {
		return (
			<div
				className={cn(
					"flex flex-wrap justify-center gap-2",
					variant === "auth" && "w-full",
				)}
			>
				{macInstallers.map(({ chip, href }) => (
					<Button
						key={chip}
						asChild
						variant={variant === "home" ? "default" : "outline"}
						size={variant === "home" ? "lg" : "sm"}
						className={cn("gap-2", variant === "auth" && "flex-1 px-2 text-xs")}
					>
						<a
							href={href}
							target="_blank"
							rel="noopener noreferrer"
							aria-label={`${label} · ${chip}`}
						>
							<FaApple className="size-4 shrink-0" />
							macOS · {chip}
						</a>
					</Button>
				))}
			</div>
		);
	}
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					aria-label={label}
					title={label}
					variant={compact ? "ghost" : "outline"}
					size={compact ? "icon-sm" : "sm"}
					className={compact ? "ml-auto size-8" : "w-full justify-start gap-2"}
				>
					<FaApple className="size-4 shrink-0" />
					{!compact && (
						<>
							{label}
							<ChevronDown className="ml-auto size-3.5" />
						</>
					)}
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				{macInstallers.map(({ chip, href }) => (
					<DropdownMenuItem asChild key={chip}>
						<a href={href} target="_blank" rel="noopener noreferrer">
							macOS · {chip}
						</a>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
