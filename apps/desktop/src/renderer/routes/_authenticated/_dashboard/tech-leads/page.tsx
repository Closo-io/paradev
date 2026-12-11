import { createFileRoute } from "@tanstack/react-router";
import { TechLeadsView } from "./components/TechLeadsView";

export const Route = createFileRoute("/_authenticated/_dashboard/tech-leads/")({
	component: TechLeadsView,
});
