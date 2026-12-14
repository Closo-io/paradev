import { useMemo } from "react";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import { authClient } from "renderer/lib/auth-client";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { usePageFavorites } from "renderer/routes/_authenticated/_dashboard/hooks/usePageFavorites";
import { usePageWorkspaceNames } from "../../hooks/usePageWorkspaceNames";
import { usePageWorkspaceProjects } from "../../hooks/usePageWorkspaceProjects";
import { PagesList, type PagesListProps } from "./components/PagesList";
import { useCreatePageWithAgent } from "./hooks/useCreatePageWithAgent";

type PagesViewProps = Pick<
	PagesListProps,
	| "search"
	| "scope"
	| "authorId"
	| "workspaceId"
	| "projectId"
	| "archived"
	| "onSearchChange"
	| "onScopeChange"
	| "onAuthorChange"
	| "onWorkspaceChange"
	| "onProjectChange"
	| "onShowArchived"
	| "onOpenPage"
>;

export function PagesView(props: PagesViewProps) {
	const { projects } = useHostProjects();
	const selectedProject = useMemo(
		() => projects.find((project) => project.id === props.projectId) ?? null,
		[projects, props.projectId],
	);
	const {
		agents,
		selectedAgentId,
		setSelectedAgentId,
		selectedAgentSupportsChat,
		creatingWithAgent,
		handleCreateWithAgent,
	} = useCreatePageWithAgent({
		projectId: props.projectId,
		projectName: selectedProject?.name ?? null,
	});
	const { data: session } = authClient.useSession();
	const { favoritePageIds, favoritePageIdSet, toggleFavorite } =
		usePageFavorites();
	const workspaceNames = usePageWorkspaceNames();
	const workspaceProjects = usePageWorkspaceProjects();

	return (
		<div className="flex h-full w-full flex-1 flex-col overflow-hidden">
			<PageHeader />

			<PagesList
				{...props}
				currentUserId={session?.user.id}
				favoritePageIds={favoritePageIds}
				favoritePageIdSet={favoritePageIdSet}
				onTogglePin={toggleFavorite}
				workspaceNames={workspaceNames}
				workspaceProjects={workspaceProjects}
				agentChoices={agents}
				selectedAgentId={selectedAgentId}
				onSelectedAgentChange={setSelectedAgentId}
				selectedAgentSupportsChat={selectedAgentSupportsChat}
				creatingWithAgent={creatingWithAgent}
				onCreateWithAgent={handleCreateWithAgent}
			/>
		</div>
	);
}
