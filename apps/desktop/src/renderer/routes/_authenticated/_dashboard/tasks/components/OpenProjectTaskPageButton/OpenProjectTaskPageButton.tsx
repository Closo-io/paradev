import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@superset/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { useMemo, useState } from "react";
import { HiCheck, HiOutlineDocumentPlus } from "react-icons/hi2";
import { useRecentProjects } from "renderer/hooks/host-projects/useRecentProjects";
import { useCreatePageWithAgent } from "renderer/routes/_authenticated/_dashboard/pages/components/PagesView/hooks/useCreatePageWithAgent";
import { ProjectThumbnail } from "renderer/routes/_authenticated/components/ProjectThumbnail";
import { useWorkspaceCreateDefaultsStore } from "renderer/stores/workspace-create-defaults";
import type { OpenProjectTask } from "../../utils/openProjectTypes";

interface OpenProjectTaskPageButtonProps {
	task: OpenProjectTask;
	variant?: "outline" | "ghost" | "secondary";
	size?: "sm" | "xs";
}

export function OpenProjectTaskPageButton({
	task,
	variant = "outline",
	size = "sm",
}: OpenProjectTaskPageButtonProps) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	const recentProjects = useRecentProjects();
	const lastProjectId = useWorkspaceCreateDefaultsStore(
		(state) => state.lastProjectId,
	);
	const defaultProjectId =
		lastProjectId && recentProjects.some((p) => p.id === lastProjectId)
			? lastProjectId
			: (recentProjects[0]?.id ?? null);
	const [projectId, setProjectId] = useState<string | null>(defaultProjectId);
	const selectedProject = useMemo(
		() => recentProjects.find((project) => project.id === projectId) ?? null,
		[recentProjects, projectId],
	);
	const { creatingWithAgent, handleCreateWithAgent } = useCreatePageWithAgent({
		projectId: selectedProject?.id ?? null,
		projectName: selectedProject?.name ?? null,
		initialBrief: [
			`Create a task document / spec for OpenProject task ${task.key}: ${task.subject}`,
			task.description ? `\nDescription:\n${task.description}` : "",
			`\nOpenProject link: ${task.url}`,
		].join(""),
	});

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					variant={variant}
					size={size}
					disabled={creatingWithAgent}
					className="gap-1.5"
				>
					<HiOutlineDocumentPlus className="size-4" />
					<Trans>Create page from task</Trans>
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-72 p-2">
				<div className="flex flex-col gap-2">
					<p className="px-1 text-xs text-muted-foreground">
						<Trans>
							Choose the Paradev project for the new page workspace:
						</Trans>
					</p>
					<Command>
						<CommandInput placeholder={t({ message: "Search projects…" })} />
						<CommandList className="max-h-56">
							<CommandEmpty>
								<Trans>No projects found.</Trans>
							</CommandEmpty>
							<CommandGroup>
								{recentProjects.map((project) => (
									<CommandItem
										key={project.id}
										value={project.name}
										onSelect={() => setProjectId(project.id)}
										className="gap-2"
									>
										<ProjectThumbnail
											projectName={project.name}
											iconUrl={project.iconUrl}
											className="size-4"
										/>
										<span className="flex-1 truncate text-sm">
											{project.name}
										</span>
										{project.id === projectId && (
											<HiCheck className="size-3.5" />
										)}
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
					<Button
						size="sm"
						disabled={!selectedProject || creatingWithAgent}
						onClick={() => {
							setOpen(false);
							void handleCreateWithAgent();
						}}
					>
						<Trans>Create page workspace</Trans>
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
