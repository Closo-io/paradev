import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function useOrganizationProfile() {
	const organizationId = useActiveOrganizationId();
	const { data: session } = authClient.useSession();
	const query = cloudTrpc.organizationProfile.get.useQuery(undefined, {
		enabled: Boolean(organizationId && session?.user?.id),
		staleTime: 5 * 60_000,
	});
	return {
		organizationId,
		profile: query.data?.profile ?? null,
		canEdit: query.data?.canEdit ?? false,
		isLoading: query.isLoading,
	};
}
