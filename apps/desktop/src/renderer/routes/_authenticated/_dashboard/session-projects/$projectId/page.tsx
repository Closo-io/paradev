import { createFileRoute } from "@tanstack/react-router";
import { SessionProjectDashboard } from "./components/SessionProjectDashboard";

export const Route = createFileRoute(
	"/_authenticated/_dashboard/session-projects/$projectId/",
)({
	component: SessionProjectDashboard,
});
