import type {
	DraggableAttributes,
	DraggableSyntheticListeners,
} from "@dnd-kit/core";
import { useMatchRoute, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { DeleteProjectDialog } from "renderer/routes/_authenticated/components/DeleteProjectDialog";
import { useCompanyDirectorOverview } from "../../hooks/useCompanyDirector";
import { useHidesActiveWorkspace } from "../../hooks/useHidesActiveWorkspace";
import type { DashboardSidebarProject } from "../../types";
import { getProjectChildrenWorkspaces } from "../../utils/projectChildren";
import { DashboardSidebarCollapsible } from "../DashboardSidebarCollapsible";
import { DashboardSidebarCollapsedProjectContent } from "./components/DashboardSidebarCollapsedProjectContent";
import { DashboardSidebarExpandedProjectContent } from "./components/DashboardSidebarExpandedProjectContent";
import { DashboardSidebarProjectContextMenu } from "./components/DashboardSidebarProjectContextMenu";
import { DashboardSidebarProjectRow } from "./components/DashboardSidebarProjectRow";
import { ImportWorktreesDialog } from "./components/ImportWorktreesDialog";
import { ProjectLeadRow } from "./components/ProjectLeadRow";
import { SessionProjectTree } from "./components/SessionProjectTree";
import { useDashboardSidebarProjectSectionActions } from "./hooks/useDashboardSidebarProjectSectionActions";

interface DashboardSidebarProjectSectionProps {
	project: DashboardSidebarProject;
	isSidebarCollapsed?: boolean;
	isDraggingProject?: boolean;
	workspaceShortcutLabels: Map<string, string>;
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
	onToggleCollapse: (projectId: string) => void;
	dragHandleListeners?: DraggableSyntheticListeners;
	dragHandleAttributes?: DraggableAttributes;
}

export function DashboardSidebarProjectSection({
	project,
	isSidebarCollapsed = false,
	isDraggingProject = false,
	workspaceShortcutLabels,
	onWorkspaceHover,
	onToggleCollapse,
	dragHandleListeners,
	dragHandleAttributes,
}: DashboardSidebarProjectSectionProps) {
	const flattenedCollapsedWorkspaces = useMemo(
		() => getProjectChildrenWorkspaces(project.children),
		[project.children],
	);

	const hidesActiveWorkspace = useHidesActiveWorkspace(
		project.isCollapsed,
		flattenedCollapsedWorkspaces,
	);

	const {
		canDeleteProject,
		cancelRename,
		confirmImportWorktrees,
		deleteSection,
		handleImportWorktrees,
		handleNewSection,
		hideProject,
		isDeleteDialogOpen,
		leaveProjectIfActive,
		openDeleteDialog,
		projectHostIds,
		setIsDeleteDialogOpen,
		handleNewWorkspace,
		handleOpenInFinder,
		handleOpenSettings,
		importableWorktrees,
		isImportingWorktrees,
		isRenaming,
		renameSection,
		renameValue,
		setImportableWorktrees,
		setRenameValue,
		startRename,
		submitRename,
		toggleSectionCollapsed,
	} = useDashboardSidebarProjectSectionActions({
		project,
	});

	const isCloudRepo = project.kind === "cloud-repo";
	const isFolder = project.kind === "folder";
	const { overview } = useCompanyDirectorOverview();
	const overviewProject = useMemo(
		() => overview?.projects.find((item) => item.id === project.id),
		[overview, project.id],
	);
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const dashboardMatch = matchRoute({
		to: "/session-projects/$projectId",
	});
	const isDashboardOpen =
		isFolder &&
		dashboardMatch !== false &&
		dashboardMatch.projectId === project.id;
	const openProjectDashboard = isFolder
		? () =>
				navigate({
					to: "/session-projects/$projectId",
					params: { projectId: project.id },
				})
		: undefined;
	const totalWorkspaceCount = flattenedCollapsedWorkspaces.length;

	const deleteProjectDialog = canDeleteProject && (
		<DeleteProjectDialog
			open={isDeleteDialogOpen}
			onOpenChange={setIsDeleteDialogOpen}
			projectId={project.id}
			projectName={project.name}
			hostIds={projectHostIds}
			onDeleted={leaveProjectIfActive}
			onHide={hideProject}
		/>
	);

	// Rendered only while open so the checkbox state resets per invocation.
	const importWorktreesDialog = importableWorktrees && (
		<ImportWorktreesDialog
			open
			worktrees={importableWorktrees}
			isImporting={isImportingWorktrees}
			onOpenChange={(open) => {
				if (!open) setImportableWorktrees(null);
			}}
			onConfirm={confirmImportWorktrees}
		/>
	);

	if (isSidebarCollapsed) {
		return (
			<DashboardSidebarProjectContextMenu
				projectId={project.id}
				kind={project.kind}
				onCreateSection={handleNewSection}
				onImportWorktrees={handleImportWorktrees}
				onOpenInFinder={handleOpenInFinder}
				onOpenSettings={handleOpenSettings}
				onHide={hideProject}
				onDelete={canDeleteProject ? openDeleteDialog : null}
				onRename={startRename}
			>
				<div className="mt-1 first:mt-0">
					<DashboardSidebarCollapsedProjectContent
						projectId={project.id}
						projectName={project.name}
						iconUrl={project.iconUrl}
						projectColor={project.color}
						isCollapsed={project.isCollapsed}
						isActive={hidesActiveWorkspace}
						totalWorkspaceCount={totalWorkspaceCount}
						workspaceShortcutLabels={workspaceShortcutLabels}
						onWorkspaceHover={onWorkspaceHover}
						onToggleCollapse={() => onToggleCollapse(project.id)}
					/>
					{importWorktreesDialog}
					{deleteProjectDialog}
				</div>
			</DashboardSidebarProjectContextMenu>
		);
	}

	return (
		<div className="group/proj mt-1 mb-0.5 first:mt-0">
			<DashboardSidebarProjectContextMenu
				projectId={project.id}
				kind={project.kind}
				onCreateSection={handleNewSection}
				onImportWorktrees={handleImportWorktrees}
				onOpenInFinder={handleOpenInFinder}
				onOpenSettings={handleOpenSettings}
				onHide={hideProject}
				onDelete={canDeleteProject ? openDeleteDialog : null}
				onRename={startRename}
				onOpenDashboard={openProjectDashboard}
			>
				<div className="mx-2 flex h-8 items-center gap-1 rounded-lg hover:bg-fill-hover transition-colors motion-reduce:transition-none">
					<DashboardSidebarProjectRow
						projectName={project.name}
						iconUrl={project.iconUrl}
						projectIcon={project.iconUrl ? null : project.projectIcon}
						projectColor={project.color}
						isCollapsed={project.isCollapsed}
						isActive={hidesActiveWorkspace || isDashboardOpen}
						runningCount={overviewProject?.runningCount ?? 0}
						isRenaming={isRenaming}
						renameValue={renameValue}
						onRenameValueChange={setRenameValue}
						onSubmitRename={submitRename}
						onCancelRename={cancelRename}
						onStartRename={isCloudRepo || isFolder ? undefined : startRename}
						onToggleCollapse={() => onToggleCollapse(project.id)}
						onOpenProject={openProjectDashboard}
						onNewWorkspace={handleNewWorkspace}
						{...(dragHandleAttributes ?? {})}
						{...(dragHandleListeners ?? {})}
					/>
					{isFolder && (
						<ProjectLeadRow
							projectId={project.id}
							overviewProject={overviewProject}
						/>
					)}
				</div>
			</DashboardSidebarProjectContextMenu>

			<DashboardSidebarCollapsible
				isCollapsed={isDraggingProject || project.isCollapsed}
			>
				<DashboardSidebarExpandedProjectContent
					containerId={project.id}
					projectId={project.id}
					isFolder={isFolder}
					workspaceShortcutLabels={workspaceShortcutLabels}
					onWorkspaceHover={onWorkspaceHover}
					onDeleteSection={deleteSection}
					onRenameSection={renameSection}
					onToggleSectionCollapse={toggleSectionCollapsed}
				/>
				{project.kind === "folder" && (
					<SessionProjectTree projectId={project.id} />
				)}
			</DashboardSidebarCollapsible>
			{importWorktreesDialog}
			{deleteProjectDialog}
		</div>
	);
}
