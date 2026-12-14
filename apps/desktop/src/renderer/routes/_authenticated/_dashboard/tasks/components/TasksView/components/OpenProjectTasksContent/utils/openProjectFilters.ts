export type OpenProjectStatusFilter =
	| "all"
	| "open"
	| "closed"
	| `status:${number}`;
export type OpenProjectAssigneeFilter =
	| "all"
	| "me"
	| "unassigned"
	| `user:${number}`;

export function statusFilterToQuery(filter: OpenProjectStatusFilter): string {
	if (filter === "all") return "";
	if (filter.startsWith("status:")) return filter.slice("status:".length);
	return filter;
}

export function assigneeFilterToQuery(
	filter: OpenProjectAssigneeFilter,
): string {
	if (filter === "all") return "";
	if (filter.startsWith("user:")) return filter.slice("user:".length);
	return filter;
}

export function isOpenProjectTaskOverdue(
	dueDate: string | null | undefined,
	isClosed: boolean,
	now = new Date(),
): boolean {
	if (!dueDate || isClosed) return false;
	const due = new Date(`${dueDate}T23:59:59`);
	if (Number.isNaN(due.getTime())) return false;
	return due.getTime() < now.getTime();
}
