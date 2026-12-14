import { Trans } from "@lingui/react/macro";
import { SidebarKbdHint } from "renderer/components/SidebarKbdHint";
import { useHotkeyDisplay } from "renderer/hotkeys";
import { useCommandPaletteToggle } from "../../hooks/useCommandPaletteToggle";

export function SidebarSearchButton() {
	const paletteToggle = useCommandPaletteToggle();
	const shortcutText = useHotkeyDisplay("OPEN_COMMAND_PALETTE").text;
	return (
		<button
			type="button"
			onPointerDown={paletteToggle.onPointerDown}
			onClick={paletteToggle.onClick}
			className="sidebar-command"
		>
			<span className="flex-1 text-left">
				<Trans>Search</Trans>
			</span>
			{shortcutText !== "Unassigned" && <SidebarKbdHint label={shortcutText} />}
		</button>
	);
}
