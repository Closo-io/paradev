import type { OpenProjectAuthType } from "@superset/shared/open-project";
import { formatOpenProjectTaskKey } from "@superset/shared/open-project";
import { TRPCError } from "@trpc/server";

export type OpenProjectFetch = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

export interface OpenProjectClientOptions {
	baseUrl: string;
	/** Optional loopback/docker-network gateway for API calls; public baseUrl is kept for user links. */
	internalBaseUrl?: string;
	token: string;
	authType: OpenProjectAuthType;
	fetchImpl?: OpenProjectFetch;
	timeoutMs?: number;
}

export interface OpenProjectProject {
	id: number;
	identifier: string;
	name: string;
	active: boolean;
}

export interface OpenProjectTask {
	id: number;
	key: string;
	subject: string;
	description: string;
	status: { id: number; name: string; isClosed: boolean };
	project: { id: number; name: string };
	assignee: { id: number; name: string } | null;
	url: string;
	updatedAt: string | null;
}

export interface ListWorkPackagesInput {
	projectId?: number;
	query?: string;
	status?: string;
	assignee?: string;
	page?: number;
	pageSize?: number;
}

export interface ListWorkPackagesResult {
	items: OpenProjectTask[];
	total: number;
	hasMore: boolean;
}

interface HalLink {
	href?: string;
	title?: string;
	id?: number;
}

interface HalWorkPackage {
	id: number;
	subject?: string;
	description?: { raw?: string } | null;
	updatedAt?: string;
	_links?: {
		status?: HalLink;
		project?: HalLink;
		assignee?: HalLink | null;
	};
	_embedded?: {
		status?: { id?: number; name?: string; isClosed?: boolean };
		project?: { id?: number; name?: string };
		assignee?: { id?: number; name?: string } | null;
	};
}

interface HalCollection<T> {
	total?: number;
	count?: number;
	_embedded?: { elements?: T[] };
}

export function buildOpenProjectAuthorization(
	authType: OpenProjectAuthType,
	token: string,
): string {
	return authType === "oidc"
		? `Bearer ${token}`
		: `Basic ${Buffer.from(`apikey:${token}`, "utf8").toString("base64")}`;
}

function mapWorkPackage(wp: HalWorkPackage, baseUrl: string): OpenProjectTask {
	const projectLink = wp._links?.project;
	const embeddedAssignee = wp._embedded?.assignee;
	const linkAssignee = wp._links?.assignee;
	const assigneeId = embeddedAssignee?.id ?? linkAssignee?.id;
	const assigneeName = embeddedAssignee
		? (embeddedAssignee.name ?? "")
		: (linkAssignee?.title ?? "");
	return {
		id: wp.id,
		key: formatOpenProjectTaskKey(wp.id),
		subject: wp.subject ?? "",
		description: wp.description?.raw ?? "",
		status: {
			id: wp._embedded?.status?.id ?? wp._links?.status?.id ?? 0,
			name: wp._embedded?.status?.name ?? wp._links?.status?.title ?? "Unknown",
			isClosed: Boolean(wp._embedded?.status?.isClosed),
		},
		project: {
			id: wp._embedded?.project?.id ?? projectLink?.id ?? 0,
			name: wp._embedded?.project?.name ?? projectLink?.title ?? "",
		},
		assignee:
			assigneeId != null ? { id: assigneeId, name: assigneeName } : null,
		url: `${baseUrl}/work_packages/${wp.id}`,
		updatedAt: wp.updatedAt ?? null,
	};
}

function buildWorkPackageFilters(input: ListWorkPackagesInput): string {
	const filters: Record<string, { operator: string; values: string[] }> = {};
	if (input.projectId != null) {
		filters.project_id = { operator: "=", values: [String(input.projectId)] };
	}
	if (input.query?.trim()) {
		filters.subject_or_id = { operator: "**", values: [input.query.trim()] };
	}
	if (input.status === "open") {
		filters.status_id = { operator: "o", values: [] };
	} else if (input.status === "closed") {
		filters.status_id = { operator: "c", values: [] };
	} else if (input.status && /^\d+$/.test(input.status)) {
		filters.status_id = { operator: "=", values: [input.status] };
	}
	if (input.assignee === "me") {
		filters.assigned_to_id = { operator: "=", values: ["me"] };
	} else if (input.assignee && /^\d+$/.test(input.assignee)) {
		filters.assigned_to_id = { operator: "=", values: [input.assignee] };
	}
	return JSON.stringify(
		Object.entries(filters).map(([key, value]) => ({ [key]: value })),
	);
}

export function createOpenProjectClient({
	baseUrl,
	internalBaseUrl = process.env.OPENPROJECT_INTERNAL_BASE_URL,
	token,
	authType,
	fetchImpl = fetch,
	timeoutMs = 10_000,
}: OpenProjectClientOptions) {
	const normalizedBase = baseUrl.replace(/\/+$/, "");
	const requestBase =
		internalBaseUrl?.trim().replace(/\/+$/, "") || normalizedBase;

	async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
		let response: Response;
		try {
			response = await fetchImpl(`${requestBase}/api/v3${path}`, {
				...init,
				headers: {
					Accept: "application/json",
					...(init.body ? { "Content-Type": "application/json" } : {}),
					Authorization: buildOpenProjectAuthorization(authType, token),
					...init.headers,
				},
				signal: AbortSignal.timeout(timeoutMs),
			});
		} catch (error) {
			const timedOut =
				error instanceof Error &&
				(error.name === "TimeoutError" || error.name === "AbortError");
			throw new TRPCError({
				code: "BAD_GATEWAY",
				message: timedOut
					? `OpenProject at ${normalizedBase} timed out. Check that the host is reachable.`
					: `OpenProject host ${normalizedBase} is unreachable. Check the URL and network.`,
				cause: error,
			});
		}

		if (!response.ok) {
			const contentType =
				response.headers.get("content-type")?.toLowerCase() ?? "";
			if (
				response.status === 403 &&
				!contentType.includes("application/json")
			) {
				throw new TRPCError({
					code: "BAD_GATEWAY",
					message: `OpenProject at ${normalizedBase} returned HTTP 403 from an upstream SSO or network gateway before reaching OpenProject. For self-hosted setups, check OPENPROJECT_INTERNAL_BASE_URL or allow OpenProject API requests through the SSO proxy.`,
				});
			}
			if (response.status === 401 || response.status === 403) {
				throw new TRPCError({
					code: "UNAUTHORIZED",
					message:
						"OpenProject rejected the API token. Check the token and auth type in organization settings.",
				});
			}
			if (response.status === 404) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: `OpenProject endpoint or work package was not found on ${normalizedBase}.`,
				});
			}
			if (response.status === 429) {
				throw new TRPCError({
					code: "TOO_MANY_REQUESTS",
					message: "OpenProject rate limit reached. Try again shortly.",
				});
			}
			throw new TRPCError({
				code: "BAD_GATEWAY",
				message: `OpenProject returned HTTP ${response.status}.`,
			});
		}

		return (await response.json()) as T;
	}

	return {
		async listProjects(): Promise<OpenProjectProject[]> {
			const data = await request<
				HalCollection<{
					id: number;
					identifier?: string;
					name?: string;
					active?: boolean;
				}>
			>("/projects?pageSize=200");
			return (data._embedded?.elements ?? []).map((project) => ({
				id: project.id,
				identifier: project.identifier ?? String(project.id),
				name: project.name ?? "",
				active: project.active ?? true,
			}));
		},

		async listWorkPackages(
			input: ListWorkPackagesInput = {},
		): Promise<ListWorkPackagesResult> {
			const pageSize = Math.min(Math.max(input.pageSize ?? 50, 1), 200);
			const page = Math.max(input.page ?? 1, 1);
			const offset = (page - 1) * pageSize;
			const params = new URLSearchParams({
				pageSize: String(pageSize),
				offset: String(offset),
				filters: buildWorkPackageFilters(input),
			});
			const data = await request<HalCollection<HalWorkPackage>>(
				`/work_packages?${params.toString()}`,
			);
			const elements = data._embedded?.elements ?? [];
			const count = data.count ?? elements.length;
			const total = data.total ?? count;
			return {
				items: elements.map((wp) => mapWorkPackage(wp, normalizedBase)),
				total,
				hasMore: offset + count < total,
			};
		},

		async getWorkPackage(id: number): Promise<OpenProjectTask> {
			const data = await request<HalWorkPackage>(`/work_packages/${id}`);
			return mapWorkPackage(data, normalizedBase);
		},

		async addWorkPackageComment(
			id: number,
			raw: string,
		): Promise<{ id: number }> {
			const data = await request<{ id?: number }>(
				`/work_packages/${id}/activities`,
				{ method: "POST", body: JSON.stringify({ comment: { raw } }) },
			);
			return { id: data.id ?? id };
		},
	};
}

export type OpenProjectClient = ReturnType<typeof createOpenProjectClient>;
