"use client";

import { Trans } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import { Skeleton } from "@superset/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/react";
import { OrganizationGeneralCard } from "../OrganizationGeneralCard";
import { OrganizationIntegrationsCard } from "../OrganizationIntegrationsCard";
import { OrganizationMembersCard } from "../OrganizationMembersCard";

export function OrganizationSettings() {
	const trpc = useTRPC();
	const { data: session } = authClient.useSession();
	const activeOrganizationId = session?.session?.activeOrganizationId;
	const organizations = useQuery(trpc.user.myOrganizations.queryOptions());
	const members = useQuery({
		...trpc.organization.listMembers.queryOptions(),
		enabled: Boolean(activeOrganizationId),
	});

	if (!activeOrganizationId) {
		return (
			<p className="text-sm text-muted-foreground">
				<Trans>Select an organization to manage its settings.</Trans>
			</p>
		);
	}

	const organization = organizations.data?.find(
		(org) => org.id === activeOrganizationId,
	);
	const myRole = members.data?.find(
		(member) => member.userId === session?.user.id,
	)?.role;

	return (
		<div className="max-w-3xl space-y-6">
			<div>
				<h2 className="text-xl font-medium">
					<Trans>Organization settings</Trans>
				</h2>
				<p className="mt-1 text-sm text-muted-foreground">
					{organization?.name ?? (
						<Trans>Manage your organization, members, and integrations.</Trans>
					)}
				</p>
			</div>
			{!organization ? (
				<div className="space-y-4">
					<Skeleton className="h-48 w-full rounded-xl" />
					<Skeleton className="h-48 w-full rounded-xl" />
				</div>
			) : (
				<>
					<OrganizationGeneralCard
						organization={organization}
						isOwner={myRole === "owner"}
					/>
					<OrganizationMembersCard
						organizationId={organization.id}
						members={members.data ?? []}
						currentUserId={session?.user.id}
						myRole={myRole}
					/>
					<OrganizationIntegrationsCard
						canEdit={myRole === "owner" || myRole === "admin"}
					/>
				</>
			)}
		</div>
	);
}
