import type { OpenProjectAuthType } from "@superset/shared/open-project";
import {
	atlasComplete,
	formatOpenProjectTaskKey,
	isClosoTracker,
	isFeatureTask,
	requiresAtlas,
	withAtlasChecklist,
} from "@superset/shared/open-project";
import { TRPCError } from "@trpc/server";
import { userError } from "../../i18n-error";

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
	assignee: { id: number; name: string; avatarUrl?: string | null } | null;
	url: string;
	updatedAt: string | null;
	priority?: { id: number; name: string } | null;
	type?: { id: number; name: string } | null;
	responsible?: { id: number; name: string } | null;
	startDate?: string | null;
	dueDate?: string | null;
	percentageDone?: number | null;
	version?: { id: number; name: string } | null;
	parent?: { id: number; key: string; subject: string } | null;
	lockVersion?: number;
	createdAt?: string | null;
}

export interface OpenProjectStatus {
	id: number;
	name: string;
	isClosed: boolean;
}

export interface OpenProjectPriority {
	id: number;
	name: string;
	isDefault?: boolean;
}

export interface OpenProjectType {
	id: number;
	name: string;
	isDefault?: boolean;
}

export interface OpenProjectUser {
	id: number;
	name: string;
	login?: string | null;
	avatarUrl?: string | null;
}

export interface OpenProjectVersion {
	id: number;
	name: string;
	status?: string | null;
	startDate?: string | null;
	endDate?: string | null;
}

export interface OpenProjectMember {
	id: number;
	name: string;
}

export interface OpenProjectActivity {
	id: number;
	comment: string;
	details: string[];
	createdAt: string | null;
	user: { id: number; name: string } | null;
}

export interface ListWorkPackageActivitiesResult {
	items: OpenProjectActivity[];
	total: number;
	hasMore: boolean;
}

export interface OpenProjectAttachment {
	id: number;
	fileName: string;
	fileSize: number | null;
	contentType: string | null;
	createdAt: string | null;
	downloadPath: string;
}

export interface OpenProjectAttachmentContent {
	fileName: string;
	contentType: string;
	base64: string;
}

export interface CreateWorkPackageInput {
	projectId: number;
	subject: string;
	description?: string;
	typeId?: number;
	statusId?: number;
	priorityId?: number;
	assigneeId?: number | null;
	responsibleId?: number | null;
	versionId?: number | null;
	parentId?: number | null;
	startDate?: string | null;
	dueDate?: string | null;
}

export interface UpdateWorkPackagePatch {
	lockVersion: number;
	subject?: string;
	description?: string;
	statusId?: number | null;
	priorityId?: number | null;
	assigneeId?: number | null;
	responsibleId?: number | null;
	versionId?: number | null;
	typeId?: number | null;
	parentId?: number | null;
	startDate?: string | null;
	dueDate?: string | null;
	percentageDone?: number;
}

export interface ListWorkPackagesInput {
	newestFirst?: boolean;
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

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

interface HalLink {
	href?: string;
	title?: string;
	id?: number;
}

interface HalUser {
	id?: number;
	name?: string;
	login?: string;
	email?: string;
	avatar?: string | null;
	_links?: { self?: HalLink; avatar?: HalLink | null };
}

interface HalWorkPackage {
	id: number;
	lockVersion?: number;
	subject?: string;
	description?: { raw?: string } | null;
	startDate?: string | null;
	dueDate?: string | null;
	percentageDone?: number | null;
	createdAt?: string;
	updatedAt?: string;
	_links?: {
		status?: HalLink;
		project?: HalLink;
		assignee?: HalLink | null;
		responsible?: HalLink | null;
		priority?: HalLink | null;
		type?: HalLink | null;
		version?: HalLink | null;
		sprint?: HalLink | null;
		parent?: HalLink | null;
	};
	_embedded?: {
		status?: { id?: number; name?: string; isClosed?: boolean };
		project?: { id?: number; name?: string };
		assignee?: HalUser | null;
		responsible?: HalUser | null;
		priority?: { id?: number; name?: string } | null;
		type?: { id?: number; name?: string } | null;
		version?: { id?: number; name?: string } | null;
		sprint?: { id?: number; name?: string } | null;
		parent?: HalWorkPackage | null;
	};
}

interface HalCollection<T> {
	total?: number;
	count?: number;
	_embedded?: { elements?: T[] };
}

interface HalActivity {
	id: number;
	comment?: { raw?: string } | null;
	details?: Array<
		| string
		| {
				label?: string;
				name?: string;
				oldValue?: string | null;
				newValue?: string | null;
				message?: string;
		  }
	>;
	createdAt?: string;
	updatedAt?: string;
	_links?: { user?: HalLink | null };
	_embedded?: { user?: HalUser | null };
}

interface HalAttachment {
	id: number;
	fileName?: string;
	fileSize?: number;
	contentType?: string;
	createdAt?: string;
	_links?: { downloadLocation?: HalLink };
}

interface HalMembership {
	id: number;
	_links?: { principal?: HalLink | null };
	_embedded?: { principal?: HalUser | null };
}

function idFromHref(href?: string): number | null {
	if (!href) return null;
	const match = /\/(\d+)(?:[/?#].*)?$/.exec(href);
	return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

function linkId(link?: HalLink | null): number | null {
	return link?.id ?? idFromHref(link?.href);
}

function mapUser(user?: HalUser | null, link?: HalLink | null) {
	const id = user?.id ?? linkId(link);
	if (id == null) return null;
	return {
		id,
		name: user?.name ?? link?.title ?? "",
		...(user?.avatar || user?._links?.avatar?.href
			? { avatarUrl: user.avatar ?? user._links?.avatar?.href ?? null }
			: {}),
	};
}

function mapNamedLink(
	embedded: { id?: number; name?: string } | null | undefined,
	link: HalLink | null | undefined,
): { id: number; name: string } | null {
	const id = embedded?.id ?? linkId(link);
	if (id == null) return null;
	return { id, name: embedded?.name ?? link?.title ?? "" };
}

function mapActivityDetail(
	detail: NonNullable<HalActivity["details"]>[number],
): string | null {
	if (typeof detail === "string") return detail.trim() || null;
	if (detail.message?.trim()) return detail.message.trim();
	const label = detail.label ?? detail.name ?? "";
	const change = [detail.oldValue, detail.newValue]
		.filter((value): value is string => Boolean(value?.trim()))
		.join(" → ");
	const text = [label, change].filter(Boolean).join(": ");
	return text || null;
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
	const embeddedParent = wp._embedded?.parent;
	const parentLink = wp._links?.parent;
	const parentId = embeddedParent?.id ?? linkId(parentLink);
	return {
		id: wp.id,
		key: formatOpenProjectTaskKey(wp.id),
		subject: wp.subject ?? "",
		description: wp.description?.raw ?? "",
		status: {
			id: wp._embedded?.status?.id ?? linkId(wp._links?.status) ?? 0,
			name: wp._embedded?.status?.name ?? wp._links?.status?.title ?? "Unknown",
			isClosed: Boolean(wp._embedded?.status?.isClosed),
		},
		project: {
			id: wp._embedded?.project?.id ?? linkId(projectLink) ?? 0,
			name: wp._embedded?.project?.name ?? projectLink?.title ?? "",
		},
		assignee: mapUser(wp._embedded?.assignee, wp._links?.assignee),
		priority: mapNamedLink(wp._embedded?.priority, wp._links?.priority),
		type: mapNamedLink(wp._embedded?.type, wp._links?.type),
		responsible: mapUser(wp._embedded?.responsible, wp._links?.responsible),
		version: mapNamedLink(
			wp._embedded?.version ?? wp._embedded?.sprint,
			wp._links?.version ?? wp._links?.sprint,
		),
		parent:
			parentId != null
				? {
						id: parentId,
						key: formatOpenProjectTaskKey(parentId),
						subject: embeddedParent?.subject ?? parentLink?.title ?? "",
					}
				: null,
		startDate: wp.startDate ?? null,
		dueDate: wp.dueDate ?? null,
		percentageDone: wp.percentageDone ?? null,
		lockVersion: wp.lockVersion ?? 0,
		createdAt: wp.createdAt ?? null,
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
	} else if (input.assignee === "unassigned") {
		filters.assigned_to_id = { operator: "!", values: [] };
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
	const isCloso = isClosoTracker(baseUrl);
	const normalizedBase = baseUrl.replace(/\/+$/, "");
	const requestBase =
		internalBaseUrl?.trim().replace(/\/+$/, "") || normalizedBase;

	async function featureType(typeId: number) {
		const types = await client.listTypes();
		return types.find((item) => item.id === typeId)?.name;
	}
	async function featureDescription(
		description: string,
		statusId: number | null | undefined,
		complete = false,
	) {
		const next = withAtlasChecklist(description);
		if (next.length > 50000)
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "OpenProject description exceeds 50000 characters.",
			});
		if (
			!atlasComplete(next) &&
			(complete ||
				(statusId != null &&
					(await client.listStatuses()).some(
						(item) => item.id === statusId && item.isClosed,
					)))
		) {
			throw userError({
				code: "BAD_REQUEST",
				message:
					"Complete the Atlas checklist and link the article before closing this feature.",
				i18nKey: "serverError.openProject.atlasRequired",
			});
		}
		return next;
	}
	async function fetchResponse(
		path: string,
		init: RequestInit = {},
	): Promise<Response> {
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
			if (response.status === 409) {
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"This OpenProject task was modified elsewhere. Refresh the task and try again.",
				});
			}
			if (response.status === 429) {
				throw new TRPCError({
					code: "TOO_MANY_REQUESTS",
					message: "OpenProject rate limit reached. Try again shortly.",
				});
			}
			if (response.status === 400 || response.status === 422) {
				let detail = "";
				if (contentType.includes("application/json")) {
					try {
						const body = (await response.json()) as {
							message?: string;
							_embedded?: { errors?: Array<{ message?: string }> };
						};
						detail =
							body._embedded?.errors
								?.map((entry) => entry.message?.trim())
								.filter(Boolean)
								.join("; ") ||
							body.message?.trim() ||
							"";
					} catch {
						detail = "";
					}
				}
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: detail
						? `OpenProject rejected the request: ${detail}`
						: `OpenProject returned HTTP ${response.status}.`,
				});
			}
			throw new TRPCError({
				code: "BAD_GATEWAY",
				message: `OpenProject returned HTTP ${response.status}.`,
			});
		}

		return response;
	}

	async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
		const response = await fetchResponse(path, init);
		return (await response.json()) as T;
	}

	async function listCollection<T, R>(
		path: string,
		map: (item: T) => R,
	): Promise<R[]> {
		const data = await request<HalCollection<T>>(
			`${path}${path.includes("?") ? "&" : "?"}pageSize=200`,
		);
		return (data._embedded?.elements ?? []).map(map);
	}

	function defaultTypeFromTypes(types: OpenProjectType[]): number | undefined {
		const preferred = types.find(
			(type) =>
				type.isDefault ||
				/^(task|задача|завдання|tâche|aufgabe)$/i.test(type.name.trim()),
		);
		return (preferred ?? types[0])?.id;
	}

	const client = {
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

		async listStatuses(): Promise<OpenProjectStatus[]> {
			return listCollection<
				{ id: number; name?: string; isClosed?: boolean },
				OpenProjectStatus
			>("/statuses", (status) => ({
				id: status.id,
				name: status.name ?? "",
				isClosed: Boolean(status.isClosed),
			}));
		},

		async listPriorities(): Promise<OpenProjectPriority[]> {
			return listCollection<
				{ id: number; name?: string; isDefault?: boolean },
				OpenProjectPriority
			>("/priorities", (priority) => ({
				id: priority.id,
				name: priority.name ?? "",
				isDefault: Boolean(priority.isDefault),
			}));
		},

		async listTypes(): Promise<OpenProjectType[]> {
			return listCollection<
				{ id: number; name?: string; isDefault?: boolean },
				OpenProjectType
			>("/types", (type) => ({
				id: type.id,
				name: type.name ?? "",
				isDefault: Boolean(type.isDefault),
			}));
		},

		async listUsers(): Promise<OpenProjectUser[]> {
			return listCollection<HalUser, OpenProjectUser>("/users", (user) => ({
				id: user.id ?? 0,
				name: user.name ?? user.login ?? "",
				login: user.login ?? null,
				avatarUrl: user.avatar ?? user._links?.avatar?.href ?? null,
			}));
		},

		async listProjectVersions(
			projectId: number,
		): Promise<OpenProjectVersion[]> {
			return listCollection<
				{
					id: number;
					name?: string;
					status?: string;
					startDate?: string | null;
					endDate?: string | null;
				},
				OpenProjectVersion
			>(`/projects/${projectId}/versions`, (version) => ({
				id: version.id,
				name: version.name ?? "",
				status: version.status ?? null,
				startDate: version.startDate ?? null,
				endDate: version.endDate ?? null,
			}));
		},

		async listProjectTypes(projectId: number): Promise<OpenProjectType[]> {
			return listCollection<
				{ id: number; name?: string; isDefault?: boolean },
				OpenProjectType
			>(`/projects/${projectId}/types`, (type) => ({
				id: type.id,
				name: type.name ?? "",
				isDefault: Boolean(type.isDefault),
			}));
		},

		async listProjectMembers(projectId: number): Promise<OpenProjectMember[]> {
			const filters = encodeURIComponent(
				JSON.stringify([
					{ project: { operator: "=", values: [String(projectId)] } },
				]),
			);
			const memberships = await listCollection<
				HalMembership,
				OpenProjectMember | null
			>(`/memberships?filters=${filters}`, (membership) => {
				const principal = membership._embedded?.principal;
				const link = membership._links?.principal;
				const id = principal?.id ?? linkId(link);
				return id != null
					? { id, name: principal?.name ?? link?.title ?? "" }
					: null;
			}).then((members) =>
				members.filter(
					(member): member is OpenProjectMember =>
						member !== null && member.id > 0,
				),
			);
			return Array.from(
				new Map(memberships.map((member) => [member.id, member])).values(),
			);
		},

		async listWorkPackages(
			input: ListWorkPackagesInput = {},
		): Promise<ListWorkPackagesResult> {
			const pageSize = Math.min(Math.max(input.pageSize ?? 50, 1), 200);
			const page = Math.max(input.page ?? 1, 1);
			const offset = (page - 1) * pageSize;
			const params = new URLSearchParams({
				pageSize: String(pageSize),
				offset: String(page),
				filters: buildWorkPackageFilters(input),
				...(input.newestFirst
					? { sortBy: JSON.stringify([["id", "desc"]]) }
					: {}),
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
				hasMore: elements.length > 0 && offset + count < total,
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

		async listWorkPackageActivities(
			id: number,
			options: { page?: number; pageSize?: number } = {},
		): Promise<ListWorkPackageActivitiesResult> {
			const pageSize = Math.min(Math.max(options.pageSize ?? 50, 1), 200);
			const page = Math.max(options.page ?? 1, 1);
			const offset = (page - 1) * pageSize;
			const data = await request<HalCollection<HalActivity>>(
				`/work_packages/${id}/activities?pageSize=${pageSize}&offset=${page}`,
			);
			const elements = data._embedded?.elements ?? [];
			const count = data.count ?? elements.length;
			const total = data.total ?? count;
			return {
				items: elements.map((activity) => {
					const user = activity._embedded?.user ?? null;
					const userLink = activity._links?.user;
					const userId = user?.id ?? linkId(userLink);
					return {
						id: activity.id,
						comment: activity.comment?.raw ?? "",
						details: (activity.details ?? [])
							.map(mapActivityDetail)
							.filter((detail): detail is string => detail !== null),
						createdAt: activity.createdAt ?? activity.updatedAt ?? null,
						user:
							userId != null
								? { id: userId, name: user?.name ?? userLink?.title ?? "" }
								: null,
					};
				}),
				total,
				hasMore: elements.length > 0 && offset + count < total,
			};
		},

		async createWorkPackage(
			input: CreateWorkPackageInput,
		): Promise<OpenProjectTask> {
			let typeId = input.typeId;
			let resolvedTypeName: string | undefined;
			if (typeId == null) {
				let types: OpenProjectType[] = [];
				try {
					types = await client.listProjectTypes(input.projectId);
				} catch {
					types = [];
				}
				if (types.length === 0) types = await client.listTypes();
				typeId = defaultTypeFromTypes(types);
				resolvedTypeName = types.find((t) => t.id === typeId)?.name;
			}
			if (typeId == null) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message:
						"OpenProject has no work package types configured for this project.",
				});
			}

			if (
				isCloso &&
				(requiresAtlas(input.description ?? "") ||
					isFeatureTask(
						resolvedTypeName ?? (await featureType(typeId)),
						input.subject,
					))
			) {
				input = {
					...input,
					description: await featureDescription(
						input.description ?? "",
						input.statusId,
					),
				};
			}
			const links: Record<string, { href: string }> = {
				type: { href: `/api/v3/types/${typeId}` },
			};
			if (input.statusId != null)
				links.status = { href: `/api/v3/statuses/${input.statusId}` };
			if (input.priorityId != null)
				links.priority = { href: `/api/v3/priorities/${input.priorityId}` };
			if (input.assigneeId != null)
				links.assignee = { href: `/api/v3/users/${input.assigneeId}` };
			if (input.responsibleId != null)
				links.responsible = { href: `/api/v3/users/${input.responsibleId}` };
			if (input.versionId != null)
				links.version = { href: `/api/v3/versions/${input.versionId}` };
			if (input.parentId != null)
				links.parent = { href: `/api/v3/work_packages/${input.parentId}` };

			const data = await request<HalWorkPackage>(
				`/projects/${input.projectId}/work_packages`,
				{
					method: "POST",
					body: JSON.stringify({
						subject: input.subject,
						...(input.description !== undefined
							? { description: { raw: input.description } }
							: {}),
						...(input.startDate !== undefined
							? { startDate: input.startDate }
							: {}),
						...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
						_links: links,
					}),
				},
			);
			return mapWorkPackage(data, normalizedBase);
		},

		async updateWorkPackage(
			id: number,
			patch: UpdateWorkPackagePatch,
			existing?: OpenProjectTask,
		): Promise<OpenProjectTask> {
			if (
				isCloso &&
				(patch.statusId != null ||
					patch.description !== undefined ||
					patch.typeId != null ||
					patch.subject !== undefined ||
					patch.percentageDone === 100)
			) {
				const current = existing ?? (await client.getWorkPackage(id));
				const text = patch.description ?? current.description;
				const type =
					patch.typeId != null
						? await featureType(patch.typeId)
						: current.type?.name;
				if (
					requiresAtlas(current.description) ||
					requiresAtlas(text) ||
					isFeatureTask(type, patch.subject ?? current.subject)
				) {
					const next = await featureDescription(
						text,
						patch.statusId,
						patch.percentageDone === 100 ||
							(patch.statusId === undefined && current.status.isClosed),
					);
					if (next !== text) patch = { ...patch, description: next };
				}
			}
			const body: Record<string, unknown> = { lockVersion: patch.lockVersion };
			const links: Record<string, { href: string } | null> = {};
			const setLink = (
				key: string,
				value: number | null | undefined,
				resource: string,
			) => {
				if (value === undefined) return;
				links[key] =
					value === null ? null : { href: `/api/v3/${resource}/${value}` };
			};

			if (patch.subject !== undefined) body.subject = patch.subject;
			if (patch.description !== undefined)
				body.description = { raw: patch.description };
			if (patch.startDate !== undefined) body.startDate = patch.startDate;
			if (patch.dueDate !== undefined) body.dueDate = patch.dueDate;
			if (patch.percentageDone !== undefined) {
				body.percentageDone = Math.min(
					100,
					Math.max(0, Math.round(patch.percentageDone)),
				);
			}

			setLink("status", patch.statusId, "statuses");
			setLink("priority", patch.priorityId, "priorities");
			setLink("type", patch.typeId, "types");
			setLink("assignee", patch.assigneeId, "users");
			setLink("responsible", patch.responsibleId, "users");
			setLink("version", patch.versionId, "versions");
			setLink("parent", patch.parentId, "work_packages");

			if (Object.keys(links).length > 0) body._links = links;
			if (Object.keys(body).length === 1) {
				return client.getWorkPackage(id);
			}

			const data = await request<HalWorkPackage>(`/work_packages/${id}`, {
				method: "PATCH",
				body: JSON.stringify(body),
			});
			return mapWorkPackage(data, normalizedBase);
		},

		async listWorkPackageAttachments(
			id: number,
		): Promise<OpenProjectAttachment[]> {
			return listCollection<HalAttachment, OpenProjectAttachment>(
				`/work_packages/${id}/attachments`,
				(attachment) => ({
					id: attachment.id,
					fileName: attachment.fileName ?? `attachment-${attachment.id}`,
					fileSize: attachment.fileSize ?? null,
					contentType: attachment.contentType ?? null,
					createdAt: attachment.createdAt ?? null,
					downloadPath:
						attachment._links?.downloadLocation?.href ??
						`/api/v3/attachments/${attachment.id}/content`,
				}),
			);
		},

		async getAttachmentContent(
			attachmentId: number,
		): Promise<OpenProjectAttachmentContent> {
			const meta = await request<HalAttachment>(`/attachments/${attachmentId}`);
			if (meta.fileSize != null && meta.fileSize > MAX_ATTACHMENT_BYTES) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Attachment is larger than the 15 MB download limit.",
				});
			}

			const response = await fetchResponse(
				`/attachments/${attachmentId}/content`,
				{
					headers: { Accept: "*/*" },
				},
			);
			const contentLength = Number(response.headers.get("content-length") ?? 0);
			if (contentLength > MAX_ATTACHMENT_BYTES) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Attachment is larger than the 15 MB download limit.",
				});
			}

			const bytes = Buffer.from(await response.arrayBuffer());
			if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Attachment is larger than the 15 MB download limit.",
				});
			}

			return {
				fileName: meta.fileName ?? `attachment-${attachmentId}`,
				contentType:
					meta.contentType ??
					response.headers.get("content-type") ??
					"application/octet-stream",
				base64: bytes.toString("base64"),
			};
		},
	};

	return client;
}

export type OpenProjectClient = ReturnType<typeof createOpenProjectClient>;
