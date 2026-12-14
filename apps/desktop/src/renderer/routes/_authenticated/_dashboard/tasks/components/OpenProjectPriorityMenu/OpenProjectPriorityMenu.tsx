import { Trans } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import type { ReactNode } from "react";
import { HiCheck, HiFlag } from "react-icons/hi2";
import type { OpenProjectPriority } from "../../utils/openProjectTypes";

interface OpenProjectPriorityMenuProps {
	currentPriorityId: number | null;
	priorities: OpenProjectPriority[];
	onSelect: (priorityId: number | null) => void;
	children: ReactNode;
}

export function OpenProjectPriorityMenu({
	currentPriorityId,
	priorities,
	onSelect,
	children,
}: OpenProjectPriorityMenuProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-52">
				<DropdownMenuItem onSelect={() => onSelect(null)} className="gap-2.5">
					<HiFlag className="size-4 text-muted-foreground" />
					<span className="flex-1 truncate text-sm">
						<Trans>No priority</Trans>
					</span>
					{currentPriorityId === null && <HiCheck className="size-3.5" />}
				</DropdownMenuItem>
				{priorities.map((priority) => (
					<DropdownMenuItem
						key={priority.id}
						onSelect={() => onSelect(priority.id)}
						className="gap-2.5"
					>
						<HiFlag
							className={
								priority.isDefault
									? "size-4 text-muted-foreground"
									: "size-4 text-amber-500"
							}
						/>
						<span className="flex-1 truncate text-sm">{priority.name}</span>
						{priority.id === currentPriorityId && (
							<HiCheck className="size-3.5" />
						)}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
