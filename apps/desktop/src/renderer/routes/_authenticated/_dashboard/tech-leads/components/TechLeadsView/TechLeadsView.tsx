import { Trans, useLingui } from "@lingui/react/macro";
import { Search } from "lucide-react";
import { useState } from "react";
import { useSessionProjects } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { TechLeadProjectCard } from "../TechLeadProjectCard";

export function TechLeadsView() {
	const projectsQuery = useSessionProjects();
	const { t } = useLingui();
	const [filter, setFilter] = useState("");
	const query = filter.trim().toLocaleLowerCase();
	const projects = (projectsQuery.data ?? []).filter(
		(project) =>
			!query ||
			[project.name, ...project.repositoryPaths].some((text) =>
				text.toLocaleLowerCase().includes(query),
			),
	);

	return (
		<main className="h-full overflow-y-auto px-6 pt-6 pb-12">
			<div className="mx-auto max-w-5xl">
				<div className="mb-5">
					<div className="flex items-center gap-2">
						<h1 className="text-lg font-semibold">
							<Trans>Tech Leads</Trans>
						</h1>
					</div>
					<p className="mt-1 max-w-2xl text-sm text-muted-foreground">
						<Trans>
							A lead coordinates one project: it sees its sessions and
							repositories, plans long-running work and reviews progress.
						</Trans>
					</p>
				</div>

				{(projectsQuery.data?.length ?? 0) > 1 && (
					<label className="mb-4 flex h-9 items-center gap-2 rounded-lg border bg-card px-3 focus-within:border-ring">
						<Search className="size-4 text-muted-foreground" />
						<input
							type="search"
							aria-label={t({ message: "Search projects" })}
							placeholder={t({ message: "Search projects…" })}
							className="w-full bg-transparent text-sm outline-none"
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						/>
					</label>
				)}
				{projectsQuery.isError && (
					<div role="alert" className="mb-3 text-sm">
						{projectsQuery.error.message}{" "}
						<button
							type="button"
							className="text-primary"
							onClick={() => void projectsQuery.refetch()}
						>
							<Trans>Try again</Trans>
						</button>
					</div>
				)}
				{projectsQuery.isLoading ? (
					<div className="text-sm text-muted-foreground">
						<Trans>Loading projects…</Trans>
					</div>
				) : projects.length === 0 && query ? (
					<Trans>No results found.</Trans>
				) : projectsQuery.isError &&
					projects.length === 0 ? null : projects.length === 0 ? (
					<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
						<Trans>
							No workspace projects yet. Create a folder project to assign a
							lead.
						</Trans>
					</div>
				) : (
					<div className="grid gap-5">
						{projects.map((project) => (
							<TechLeadProjectCard key={project.id} project={project} />
						))}
					</div>
				)}
			</div>
		</main>
	);
}
