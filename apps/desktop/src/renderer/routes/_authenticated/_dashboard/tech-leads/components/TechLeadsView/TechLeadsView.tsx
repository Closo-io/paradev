import { Trans } from "@lingui/react/macro";
import { Bot } from "lucide-react";
import { useSessionProjects } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { TechLeadProjectCard } from "../TechLeadProjectCard";

export function TechLeadsView() {
	const projectsQuery = useSessionProjects();
	const projects = projectsQuery.data ?? [];

	return (
		<main className="flex h-full flex-col overflow-y-auto p-6">
			<div className="mb-5">
				<div className="flex items-center gap-2">
					<Bot className="size-5 text-muted-foreground" />
					<h1 className="text-xl font-semibold">
						<Trans>Tech Leads</Trans>
					</h1>
				</div>
				<p className="mt-1 text-sm text-muted-foreground">
					<Trans>
						A lead coordinates one project: it sees its sessions and
						repositories, plans long-running work and reviews progress.
					</Trans>
				</p>
			</div>

			{projectsQuery.isLoading ? (
				<div className="text-sm text-muted-foreground">
					<Trans>Loading projects…</Trans>
				</div>
			) : projects.length === 0 ? (
				<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
					<Trans>
						No workspace projects yet. Create a folder project to assign a lead.
					</Trans>
				</div>
			) : (
				<div className="grid gap-4 xl:grid-cols-2">
					{projects.map((project) => (
						<TechLeadProjectCard key={project.id} project={project} />
					))}
				</div>
			)}
		</main>
	);
}
