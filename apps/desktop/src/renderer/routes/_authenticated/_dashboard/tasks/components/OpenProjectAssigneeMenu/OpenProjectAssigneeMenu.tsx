import { Trans, useLingui } from "@lingui/react/macro";
import { Avatar } from "@superset/ui/atoms/Avatar";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@superset/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { type ReactNode, useState } from "react";
import { HiCheck, HiOutlineUserCircle } from "react-icons/hi2";
import type { OpenProjectUser } from "../../utils/openProjectTypes";

interface OpenProjectAssigneeMenuProps {
	assigneeId: number | null;
	users: OpenProjectUser[];
	onSelect: (assigneeId: number | null) => void;
	children: ReactNode;
	align?: "start" | "end";
	emptyLabel?: ReactNode;
	searchPlaceholder?: string;
}

export function OpenProjectAssigneeMenu({
	assigneeId,
	users,
	onSelect,
	children,
	align = "start",
	emptyLabel,
	searchPlaceholder,
}: OpenProjectAssigneeMenuProps) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);

	const select = (next: number | null) => {
		setOpen(false);
		if (next !== assigneeId) onSelect(next);
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>{children}</PopoverTrigger>
			<PopoverContent align={align} className="w-64 p-0">
				<Command>
					<CommandInput
						placeholder={searchPlaceholder ?? t({ message: "Assign to…" })}
					/>
					<CommandList className="max-h-72">
						<CommandEmpty>
							<Trans>No people found.</Trans>
						</CommandEmpty>
						<CommandGroup>
							<CommandItem onSelect={() => select(null)} className="gap-2">
								<HiOutlineUserCircle className="size-5 text-muted-foreground" />
								<span className="flex-1 text-sm">
									{emptyLabel ?? <Trans>No assignee</Trans>}
								</span>
								{assigneeId === null && <HiCheck className="size-3.5" />}
							</CommandItem>
							{users.map((user) => (
								<CommandItem
									key={user.id}
									value={`${user.name} ${user.login ?? ""}`}
									onSelect={() => select(user.id)}
									className="gap-2"
								>
									<Avatar
										size="xs"
										fullName={user.name}
										image={user.avatarUrl ?? undefined}
										className="rounded-full"
									/>
									<span className="flex-1 truncate text-sm">{user.name}</span>
									{user.id === assigneeId && <HiCheck className="size-3.5" />}
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
