import { Trans } from "@lingui/react/macro";
import { SidebarKbdHint } from "renderer/components/SidebarKbdHint";
import { useHotkeyDisplay } from "renderer/hotkeys";
import { useOpenNewWorkspaceInViewedProject } from "renderer/routes/_authenticated/_dashboard/hooks/useOpenNewWorkspaceInViewedProject";

export function SidebarNewWorkspaceButton() {
	const openNewWorkspace = useOpenNewWorkspaceInViewedProject();
	const shortcutText = useHotkeyDisplay("NEW_WORKSPACE").text;
	return (
		<button
			type="button"
			onClick={openNewWorkspace}
			className="sidebar-command"
		>
			<span className="flex-1 truncate text-left whitespace-nowrap">
				<Trans>New assignment</Trans>
			</span>
			<SidebarKbdHint label={shortcutText} />
		</button>
	);
}
