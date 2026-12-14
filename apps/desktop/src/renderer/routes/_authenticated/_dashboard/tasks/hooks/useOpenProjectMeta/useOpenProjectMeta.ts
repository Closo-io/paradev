import { cloudTrpc } from "renderer/lib/cloud-trpc";

const META_STALE_MS = 5 * 60_000;

export function useOpenProjectMeta(enabled = true) {
	const queryOptions = { enabled, staleTime: META_STALE_MS, retry: false };
	const statuses = cloudTrpc.openProject.listStatuses.useQuery(
		undefined,
		queryOptions,
	);
	const priorities = cloudTrpc.openProject.listPriorities.useQuery(
		undefined,
		queryOptions,
	);
	const types = cloudTrpc.openProject.listTypes.useQuery(
		undefined,
		queryOptions,
	);
	const users = cloudTrpc.openProject.listUsers.useQuery(
		undefined,
		queryOptions,
	);

	return {
		statuses: statuses.data ?? [],
		priorities: priorities.data ?? [],
		types: types.data ?? [],
		users: users.data ?? [],
		isLoading:
			statuses.isLoading ||
			priorities.isLoading ||
			types.isLoading ||
			users.isLoading,
	};
}
