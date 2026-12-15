import { useMemo } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export interface OpenProjectTaskFilters {
	projectId?: number;
	search: string;
	status: string;
	assignee: string;
	enabled: boolean;
}

const TASKS_STALE_MS = 30_000;

export function useOpenProjectTasks(filters: OpenProjectTaskFilters) {
	const input = useMemo(
		() => ({
			...(filters.projectId ? { projectId: filters.projectId } : {}),
			...(filters.search.trim() ? { query: filters.search.trim() } : {}),
			...(filters.status ? { status: filters.status } : {}),
			...(filters.assignee ? { assignee: filters.assignee } : {}),
			pageSize: 50,
		}),
		[filters.projectId, filters.search, filters.status, filters.assignee],
	);
	const query = cloudTrpc.openProject.listTasks.useInfiniteQuery(input, {
		enabled: filters.enabled,
		getNextPageParam: (lastPage, allPages) =>
			lastPage.hasMore ? allPages.length + 1 : undefined,

		staleTime: TASKS_STALE_MS,
		retry: false,
	});

	const tasks = useMemo(
		() => query.data?.pages.flatMap((page) => page.items) ?? [],
		[query.data],
	);
	const total = query.data?.pages[0]?.total ?? tasks.length;

	return { ...query, tasks, total, input };
}
