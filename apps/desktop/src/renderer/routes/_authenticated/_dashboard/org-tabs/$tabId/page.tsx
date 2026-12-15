import { Trans } from "@lingui/react/macro";
import { ATLAS_ORIGIN, atlasArticle } from "@superset/shared/open-project";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@superset/ui/empty";
import { Skeleton } from "@superset/ui/skeleton";
import { createFileRoute } from "@tanstack/react-router";
import { LuCompass, LuSearchX } from "react-icons/lu";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { useOrganizationProfile } from "renderer/routes/_authenticated/_dashboard/hooks/useOrganizationProfile";
import { AtlasView } from "./components/AtlasView";
import { safeOrgTabUrl } from "./utils/safeOrgTabUrl";

export const Route = createFileRoute(
	"/_authenticated/_dashboard/org-tabs/$tabId/",
)({
	component: OrgTabPage,
	validateSearch: (search: Record<string, unknown>): { article?: string } => {
		const article =
			typeof search.article === "string" ? atlasArticle(search.article) : null;
		return article ? { article } : {};
	},
});

function OrgTabPage() {
	const { tabId } = Route.useParams();
	const { article } = Route.useSearch();
	const { profile, isLoading, organizationId } = useOrganizationProfile();
	const tab = profile?.tabs.find((item) => item.id === tabId);
	const url = tab?.kind === "url" ? safeOrgTabUrl(tab.url) : null;

	if (tabId === "atlas" && organizationId && url === `${ATLAS_ORIGIN}/`) {
		return (
			<AtlasView
				key={JSON.stringify([organizationId, article])}
				organizationId={organizationId}
				articleUrl={article}
			/>
		);
	}
	return (
		<div className="flex h-full w-full flex-col overflow-hidden">
			<PageHeader
				start={
					<h1 className="truncate text-sm font-medium text-foreground">
						{tab?.title ?? tabId}
					</h1>
				}
			/>
			{isLoading && !profile ? (
				<div className="flex flex-1 items-center justify-center p-8">
					<Skeleton className="h-40 w-full max-w-md rounded-xl" />
				</div>
			) : !tab ? (
				<Empty className="flex-1">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<LuSearchX />
						</EmptyMedia>
						<EmptyTitle>
							<Trans>Tab not found</Trans>
						</EmptyTitle>
						<EmptyDescription>
							<Trans>This tab is not part of your organization profile.</Trans>
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : tab.kind === "url" && url ? (
				<iframe
					src={url}
					title={tab.title}
					sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
					referrerPolicy="no-referrer"
					className="min-h-0 w-full flex-1 border-0 bg-background"
				/>
			) : tab.kind === "url" ? (
				<Empty className="flex-1">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<LuCompass />
						</EmptyMedia>
						<EmptyTitle>
							<Trans>Invalid tab URL</Trans>
						</EmptyTitle>
						<EmptyDescription>
							<Trans>Only http and https links can open in a tab.</Trans>
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<Empty className="flex-1">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<LuCompass />
						</EmptyMedia>
						<EmptyTitle>{tab.placeholderTitle ?? tab.title}</EmptyTitle>
						<EmptyDescription>
							{tab.placeholderDescription ?? <Trans>Coming Soon</Trans>}
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
		</div>
	);
}
