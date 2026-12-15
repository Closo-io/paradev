interface SidebarKbdHintProps {
	label: string;
}

/**
 * Keycap-style shortcut hint for a sidebar nav item. Invisible until the
 * parent row (which carries the `group` class) is hovered or focused; toggled
 * via `visibility` so it always reserves its space and the row never shifts.
 */
export function SidebarKbdHint({ label }: SidebarKbdHintProps) {
	return (
		<kbd className="inline-flex shrink-0 items-center font-sans text-xs text-muted-foreground tabular-nums">
			{label}
		</kbd>
	);
}
