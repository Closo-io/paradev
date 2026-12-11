import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { Spinner } from "@superset/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@superset/ui/toggle-group";
import { useMatchRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { LuCheck, LuFolder, LuGlobe } from "react-icons/lu";
import { PluginIcon } from "renderer/components/PluginIcon";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import type { CatalogPlugin } from "renderer/hooks/usePluginCatalog";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useOrganizationProfile } from "renderer/routes/_authenticated/_dashboard/hooks/useOrganizationProfile";
import { usePluginMutations } from "renderer/routes/_authenticated/_dashboard/hooks/usePluginMutations";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { findOrganizationCatalogPlugin } from "../../utils/resolveFeaturedPlugin";

type PluginScope = "global" | "project";

interface OrganizationPackSectionProps {
	catalog: CatalogPlugin[];
}

export function OrganizationPackSection({
	catalog,
}: OrganizationPackSectionProps) {
	const { t } = useLingui();
	const { organizationId, profile } = useOrganizationProfile();
	const featured = profile?.featuredPlugins ?? [];
	const { projects } = useHostProjects();
	const { workspaces } = useHostWorkspaces();
	const matchRoute = useMatchRoute();
	const utils = electronTrpc.useUtils();
	const { install, pendingPluginNames } = usePluginMutations();
	const [scopeOverrides, setScopeOverrides] = useState<
		Record<string, PluginScope>
	>({});

	const workspaceMatch = matchRoute({ to: "/workspace/$workspaceId" });
	const activeProjectId = workspaceMatch
		? workspaces.find(
				(workspace) => workspace.id === workspaceMatch.workspaceId,
			)?.projectId
		: undefined;
	const repoProjects = useMemo(
		() => projects.filter((project) => Boolean(project.repoPath)),
		[projects],
	);
	const defaultProject =
		repoProjects.find((project) => project.id === activeProjectId) ??
		repoProjects[0];
	const [projectPath, setProjectPath] = useState<string | undefined>(undefined);
	const selectedRepoPath = projectPath ?? defaultProject?.repoPath ?? "";

	const featuredNames = useMemo(
		() => featured.map((plugin) => plugin.name),
		[featured],
	);
	const projectStatus = electronTrpc.plugins.projectSkillsStatus.useQuery(
		{ repoPath: selectedRepoPath, names: featuredNames },
		{ enabled: Boolean(selectedRepoPath && featuredNames.length > 0) },
	);

	const installProject = electronTrpc.plugins.installProjectSkills.useMutation({
		onSuccess: (result) => {
			toast.success(t({ message: "Project skills activated" }), {
				description: t({
					message: `Installed ${result.installedSkills.length} skill(s) into this project.`,
				}),
			});
			void utils.plugins.projectSkillsStatus.invalidate();
		},
		onError: (error) =>
			toast.error(t({ message: "Project activation failed" }), {
				description: errorMessage(error),
			}),
	});

	if (!organizationId || featured.length === 0) return null;

	const busy =
		installProject.isPending ||
		featuredNames.some((name) => pendingPluginNames.includes(name));

	return (
		<section className="flex flex-col gap-3">
			<div className="flex items-center justify-between gap-3">
				<h2 className="text-sm font-semibold text-foreground">
					<Trans>Organization pack</Trans>
				</h2>
				{repoProjects.length > 0 && (
					<Select value={selectedRepoPath} onValueChange={setProjectPath}>
						<SelectTrigger size="sm" className="max-w-64">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{repoProjects.map((project) => (
								<SelectItem
									key={project.projectKey}
									value={project.repoPath as string}
								>
									{project.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			</div>
			<div className="flex flex-col gap-2">
				{featured.map((item) => {
					const plugin = findOrganizationCatalogPlugin(
						catalog,
						organizationId,
						item.name,
					);
					const scope = scopeOverrides[item.name] ?? item.recommendedScope;
					const isGlobalActive = Boolean(plugin?.installed);
					const isProjectActive = Boolean(projectStatus.data?.[item.name]);
					const isActive =
						scope === "global" ? isGlobalActive : isProjectActive;
					return (
						<div
							key={item.name}
							className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center"
						>
							<div className="flex min-w-0 flex-1 items-center gap-3">
								<PluginIcon
									pluginName={item.name}
									icon={plugin?.interface.icon}
									iconUrl={plugin?.iconUrl}
								/>
								<div className="min-w-0">
									<div className="truncate text-sm font-medium text-foreground">
										{plugin?.interface.displayName ?? item.name}
									</div>
									<div className="line-clamp-2 text-xs text-muted-foreground">
										{plugin?.description ||
											t({
												message: "Recommended by your organization",
											})}
									</div>
								</div>
							</div>
							<div className="flex shrink-0 items-center gap-2">
								<ToggleGroup
									type="single"
									variant="outline"
									size="sm"
									value={scope}
									onValueChange={(value) => {
										if (value === "global" || value === "project") {
											setScopeOverrides((prev) => ({
												...prev,
												[item.name]: value,
											}));
										}
									}}
								>
									<ToggleGroupItem
										value="global"
										aria-label={t({ message: "Globally (all agents)" })}
									>
										<LuGlobe className="size-3.5" />
										<span className="hidden md:inline">
											<Trans>Global</Trans>
										</span>
									</ToggleGroupItem>
									<ToggleGroupItem
										value="project"
										aria-label={t({ message: "Only this project" })}
									>
										<LuFolder className="size-3.5" />
										<span className="hidden md:inline">
											<Trans>Project</Trans>
										</span>
									</ToggleGroupItem>
								</ToggleGroup>
								<Button
									size="sm"
									variant={isActive ? "outline" : "default"}
									disabled={
										busy ||
										isActive ||
										(scope === "project" && !selectedRepoPath)
									}
									onClick={() => {
										if (scope === "global") {
											void install(item.name, plugin?.marketplace);
										} else if (selectedRepoPath) {
											installProject.mutate({
												name: item.name,
												marketplace: plugin?.marketplace,
												repoPath: selectedRepoPath,
											});
										}
									}}
								>
									{isActive ? (
										<>
											<LuCheck className="size-3.5" />
											<Trans>Activated</Trans>
										</>
									) : installProject.isPending ? (
										<Spinner className="size-3.5" />
									) : (
										<Trans>Activate</Trans>
									)}
								</Button>
							</div>
						</div>
					);
				})}
			</div>
		</section>
	);
}
