import { Trans } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { HiCheck } from "react-icons/hi2";
import type { OpenProjectStatus } from "../../utils/openProjectTypes";

interface OpenProjectStatusMenuProps {
	currentStatusId: number;
	statuses: OpenProjectStatus[];
	onSelect: (statusId: number) => void;
	children: ReactNode;
	disabled?: boolean;
}

export function openProjectStatusColor(isClosed: boolean): string {
	return isClosed ? "bg-emerald-500" : "bg-blue-500";
}

export function OpenProjectStatusMenu({
	currentStatusId,
	statuses,
	onSelect,
	children,
	disabled,
}: OpenProjectStatusMenuProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild disabled={disabled}>
				{children}
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-56">
				{statuses.length === 0 ? (
					<DropdownMenuItem disabled>
						<Trans>No statuses available</Trans>
					</DropdownMenuItem>
				) : (
					statuses.map((status) => (
						<DropdownMenuItem
							key={status.id}
							onSelect={() => {
								if (status.id !== currentStatusId) onSelect(status.id);
							}}
							className="gap-2.5"
						>
							<span
								className={cn(
									"size-2 shrink-0 rounded-full",
									openProjectStatusColor(status.isClosed),
								)}
							/>
							<span className="flex-1 truncate text-sm">{status.name}</span>
							{status.id === currentStatusId && (
								<HiCheck className="size-3.5" />
							)}
						</DropdownMenuItem>
					))
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
