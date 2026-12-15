import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { LoaderCircle } from "lucide-react";
import { type ComponentPropsWithoutRef, forwardRef } from "react";
import { HiChevronRight, HiMiniPlus } from "react-icons/hi2";
import { RenameInput } from "renderer/screens/main/components/WorkspaceSidebar/RenameInput";

interface DashboardSidebarProjectRowProps
	extends ComponentPropsWithoutRef<"div"> {
	projectName: string;
	iconUrl: string | null;
	projectIcon?: string | null;
	projectColor: string | null;
	isCollapsed: boolean;
	isActive?: boolean;
	runningCount?: number;
	isRenaming: boolean;
	renameValue: string;
	onRenameValueChange: (value: string) => void;
	onSubmitRename: () => void;
	onCancelRename: () => void;
	/** Absent when the name is not the user's to change. */
	onStartRename?: () => void;
	onToggleCollapse: () => void;
	onOpenProject?: () => void;
	onNewWorkspace: () => void;
}

export const DashboardSidebarProjectRow = forwardRef<
	HTMLDivElement,
	DashboardSidebarProjectRowProps
>(
	(
		{
			projectName,
			iconUrl: _iconUrl,
			projectIcon: _projectIcon,
			projectColor: _projectColor,
			isCollapsed,
			isActive = false,
			runningCount = 0,
			isRenaming,
			renameValue,
			onRenameValueChange,
			onSubmitRename,
			onCancelRename,
			onStartRename,
			onToggleCollapse,
			onOpenProject,
			onNewWorkspace,
			className,
			...props
		},
		ref,
	) => {
		const { t } = useLingui();
		const handleRowActivate = onOpenProject ?? onToggleCollapse;
		return (
			// biome-ignore lint/a11y/noStaticElementInteractions: The header acts as a single toggle target in view mode while preserving nested inline controls.
			<div
				ref={ref}
				role={isRenaming ? undefined : "button"}
				tabIndex={isRenaming ? undefined : 0}
				onClick={isRenaming ? undefined : handleRowActivate}
				onDoubleClick={isRenaming ? undefined : onStartRename}
				onKeyDown={
					isRenaming
						? undefined
						: (event) => {
								if (event.key === "Enter" || event.key === " ") {
									event.preventDefault();
									handleRowActivate();
								}
							}
				}
				className={cn(
					"group flex min-w-0 flex-1 h-[30px] items-center gap-2 rounded-md px-1 text-sm font-[550] text-foreground",
					"transition-colors duration-150",
					isActive
						? "bg-primary/10 hover:bg-primary/10"
						: "hover:bg-fill-hover",
					className,
				)}
				{...props}
			>
				<button
					type="button"
					aria-expanded={!isCollapsed}
					aria-label={
						isCollapsed ? t({ message: "Expand" }) : t({ message: "Collapse" })
					}
					onClick={(event) => {
						event.stopPropagation();
						onToggleCollapse();
					}}
					onKeyDown={(event) => event.stopPropagation()}
					className="flex size-3 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-transform duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:text-foreground motion-reduce:transition-none"
					style={{ transform: isCollapsed ? "rotate(0deg)" : "rotate(90deg)" }}
				>
					<HiChevronRight className="size-3" />
				</button>
				{isRenaming ? (
					<RenameInput
						value={renameValue}
						onChange={onRenameValueChange}
						onSubmit={onSubmitRename}
						onCancel={onCancelRename}
						aria-label={t({ message: "Project name" })}
						className="-ml-1 h-5 min-w-0 flex-1 bg-transparent border-none px-1 py-0 text-xs font-medium outline-none"
					/>
				) : (
					<span className="min-w-0 flex-1 truncate tracking-[-0.005em]">
						{projectName}
					</span>
				)}

				{!isRenaming && (
					<div className="relative ml-auto flex h-5 min-w-5 shrink-0 items-center justify-end">
						{runningCount > 0 && (
							<span className="inline-flex items-center gap-1 text-xs text-blue-600 tabular-nums group-hover:opacity-0 group-focus-within:opacity-0 dark:text-blue-300">
								<SpinningIcon
									icon={LoaderCircle}
									className="size-2.5 animate-spin motion-reduce:animate-none"
								/>
								{runningCount}
							</span>
						)}
						<Tooltip delayDuration={500}>
							<TooltipTrigger asChild>
								<button
									type="button"
									onClick={(event) => {
										event.stopPropagation();
										onNewWorkspace();
									}}
									onKeyDown={(event) => event.stopPropagation()}
									onContextMenu={(event) => event.stopPropagation()}
									aria-label={t({
										message: "New workspace",
									})}
									className="absolute right-0 flex size-5 items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-fill-hover focus-visible:ring-1 focus-visible:ring-ring motion-reduce:transition-none"
								>
									<HiMiniPlus className="size-3.5 text-muted-foreground" />
								</button>
							</TooltipTrigger>
							<TooltipContent side="bottom">
								<Trans>New workspace</Trans>
							</TooltipContent>
						</Tooltip>
					</div>
				)}
			</div>
		);
	},
);
