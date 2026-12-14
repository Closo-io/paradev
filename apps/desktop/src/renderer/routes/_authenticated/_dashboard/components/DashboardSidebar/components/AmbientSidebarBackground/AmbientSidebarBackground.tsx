import "./AmbientSidebarBackground.css";
import type { SidebarActivity } from "../../utils/directorSidebar";

export function AmbientSidebarBackground({
	activity,
}: {
	activity: SidebarActivity;
}) {
	return (
		<div
			className="ambient-sidebar-bg"
			data-activity={activity}
			aria-hidden="true"
		>
			<i className="ambient-calm" />
			<i className="ambient-active" />
			<i className="ambient-attn" />
		</div>
	);
}
