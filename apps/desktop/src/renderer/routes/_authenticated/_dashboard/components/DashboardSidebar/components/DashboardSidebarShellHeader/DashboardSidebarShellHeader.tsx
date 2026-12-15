import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { DirectorNavRow } from "../DirectorNavRow";
import { SidebarNewWorkspaceButton } from "../SidebarNewWorkspaceButton";
import { SidebarSearchButton } from "../SidebarSearchButton";

/** The list panel's header in the redesigned shell, where the rail holds navigation. */
export function DashboardSidebarShellHeader() {
	const orgId = useActiveOrganizationId();
	const { data: orgs } = cloudTrpc.organization.list.useQuery(undefined, {
		staleTime: 60000,
	});
	const name = orgs?.find((org) => org.id === orgId)?.name;
	return (
		<div className="mx-2 flex flex-col border-b border-foreground/10 py-2">
			<div className="mb-1 flex h-8 items-center px-6 text-[14px] font-semibold">
				<span className="truncate">{name}</span>
			</div>
			<SidebarNewWorkspaceButton />
			<SidebarSearchButton />
			<DirectorNavRow />
		</div>
	);
}
