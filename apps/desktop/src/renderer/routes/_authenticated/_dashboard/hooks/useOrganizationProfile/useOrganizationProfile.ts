import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function useOrganizationProfile() {
	const organizationId = useActiveOrganizationId();
	const query = cloudTrpc.organizationProfile.get.useQuery(undefined, {
		enabled: Boolean(organizationId),
		staleTime: 5 * 60_000,
		queryKeyHashFn: (queryKey) =>
			JSON.stringify([...queryKey, organizationId ?? "none"]),
	});
	return {
		organizationId,
		profile: query.data?.profile ?? null,
		canEdit: query.data?.canEdit ?? false,
		isLoading: query.isLoading,
	};
}
