import { describe, expect, test } from "bun:test";
import { recordAtlasArticle } from "@superset/shared/open-project";
import {
	buildOpenProjectAuthorization,
	createOpenProjectClient,
	type OpenProjectFetch,
} from "./client";

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

describe("OpenProject client", () => {
	test("orders new task alerts by descending numeric id without reordering the task list", async () => {
		const ordering: (string | null)[] = [];
		const client = createOpenProjectClient({
			baseUrl: "https://example.com",
			token: "fixture",
			authType: "api_key",
			fetchImpl: async (url) => {
				ordering.push(new URL(String(url)).searchParams.get("sortBy"));
				return jsonResponse({ _embedded: { elements: [] } });
			},
		});
		await client.listWorkPackages({ newestFirst: true });
		await client.listWorkPackages();
		expect(ordering).toEqual([JSON.stringify([["id", "desc"]]), null]);
	});
	test("uses one-based HAL page numbers for tasks and activities and stops on an empty page", async () => {
		const offsets: string[] = [];
		const client = createOpenProjectClient({
			baseUrl: "https://example.com",
			token: "fixture",
			authType: "api_key",
			fetchImpl: async (url) => {
				offsets.push(new URL(String(url)).searchParams.get("offset") ?? "");
				return jsonResponse({
					total: 197,
					count: 0,
					_embedded: { elements: [] },
				});
			},
		});
		await client.listWorkPackages();
		expect(
			(await client.listWorkPackages({ page: 2, pageSize: 50 })).hasMore,
		).toBe(false);
		expect(
			(await client.listWorkPackageActivities(8, { page: 3, pageSize: 20 }))
				.hasMore,
		).toBe(false);
		expect(offsets).toEqual(["1", "2", "3"]);
	});
	test("sends Basic auth for api_key and Bearer for oidc", () => {
		expect(buildOpenProjectAuthorization("api_key", "secret")).toBe(
			`Basic ${Buffer.from("apikey:secret").toString("base64")}`,
		);
		expect(buildOpenProjectAuthorization("oidc", "jwt-token")).toBe(
			"Bearer jwt-token",
		);
	});

	test("maps HAL work packages and posts comments", async () => {
		const calls: Array<{ url: string; init?: RequestInit }> = [];
		const fetchImpl: OpenProjectFetch = async (url, init) => {
			calls.push({ url: String(url), init });
			if (String(url).includes("/activities")) {
				return jsonResponse({ id: 555 });
			}
			return jsonResponse({
				total: 1,
				count: 1,
				_embedded: {
					elements: [
						{
							id: 142,
							subject: "Fix login redirect",
							description: { raw: "Users land on /404" },
							updatedAt: "2026-12-01T10:00:00Z",
							_links: {
								status: { id: 2, title: "In Progress" },
								project: { id: 3, title: "Core" },
							},
						},
					],
				},
			});
		};
		const client = createOpenProjectClient({
			baseUrl: "https://op.closo.io/",
			token: "tok",
			authType: "api_key",
			fetchImpl,
		});
		const result = await client.listWorkPackages({
			projectId: 3,
			query: "login",
		});
		expect(result.items).toEqual([
			{
				id: 142,
				key: "OP-142",
				subject: "Fix login redirect",
				description: "Users land on /404",
				status: { id: 2, name: "In Progress", isClosed: false },
				project: { id: 3, name: "Core" },
				assignee: null,
				priority: null,
				type: null,
				responsible: null,
				version: null,
				parent: null,
				startDate: null,
				dueDate: null,
				percentageDone: null,
				lockVersion: 0,
				createdAt: null,
				url: "https://op.closo.io/work_packages/142",
				updatedAt: "2026-12-01T10:00:00Z",
			},
		]);
		expect(result.hasMore).toBe(false);
		expect(new URL(String(calls[0]?.url)).searchParams.get("filters")).toBe(
			'[{"project_id":{"operator":"=","values":["3"]}},{"subject_or_id":{"operator":"**","values":["login"]}}]',
		);
		expect(calls[0]?.init?.headers).toMatchObject({
			Authorization: buildOpenProjectAuthorization("api_key", "tok"),
		});

		const comment = await client.addWorkPackageComment(142, "PR opened");
		expect(comment).toEqual({ id: 555 });
		expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
			comment: { raw: "PR opened" },
		});
	});

	test("builds valid OpenProject v3 status and assignee filters", async () => {
		const sentFilters: string[] = [];
		const client = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async (url) => {
				sentFilters.push(
					new URL(String(url)).searchParams.get("filters") ?? "",
				);
				return jsonResponse({
					total: 0,
					count: 0,
					_embedded: { elements: [] },
				});
			},
		});

		await client.listWorkPackages({ status: "open" });
		await client.listWorkPackages({ status: "closed" });
		await client.listWorkPackages({ status: "7" });
		await client.listWorkPackages({ assignee: "me" });
		await client.listWorkPackages({ assignee: "unassigned" });
		await client.listWorkPackages({ assignee: "42" });
		await client.listWorkPackages({
			projectId: 3,
			query: " login ",
			status: "open",
			assignee: "me",
		});
		await client.listWorkPackages();

		expect(sentFilters).toEqual([
			'[{"status_id":{"operator":"o","values":[]}}]',
			'[{"status_id":{"operator":"c","values":[]}}]',
			'[{"status_id":{"operator":"=","values":["7"]}}]',
			'[{"assigned_to_id":{"operator":"=","values":["me"]}}]',
			'[{"assigned_to_id":{"operator":"!","values":[]}}]',
			'[{"assigned_to_id":{"operator":"=","values":["42"]}}]',
			'[{"project_id":{"operator":"=","values":["3"]}},{"subject_or_id":{"operator":"**","values":["login"]}},{"status_id":{"operator":"o","values":[]}},{"assigned_to_id":{"operator":"=","values":["me"]}}]',
			"[]",
		]);
		for (const raw of sentFilters) {
			expect(Array.isArray(JSON.parse(raw))).toBe(true);
		}
	});

	test("routes API calls through internalBaseUrl while keeping public task URLs", async () => {
		const urls: string[] = [];
		const client = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			internalBaseUrl: "http://op-gateway:8080/",
			token: "tok",
			authType: "api_key",
			fetchImpl: async (url) => {
				urls.push(String(url));
				return jsonResponse({
					id: 42,
					subject: "Deploy",
					_embedded: { status: { id: 2, name: "Open", isClosed: false } },
				});
			},
		});
		const task = await client.getWorkPackage(42);
		expect(urls).toEqual(["http://op-gateway:8080/api/v3/work_packages/42"]);
		expect(task.url).toBe("https://op.closo.io/work_packages/42");
	});

	test("distinguishes JSON 401/403 token rejections from an HTML 403 edge gateway page", async () => {
		const clientFor = (response: Response) =>
			createOpenProjectClient({
				baseUrl: "https://op.closo.io",
				token: "tok",
				authType: "api_key",
				fetchImpl: async () => response,
			});

		await expect(
			clientFor(jsonResponse({}, 401)).listProjects(),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
		await expect(
			clientFor(jsonResponse({}, 403)).listProjects(),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
		await expect(
			clientFor(
				new Response("<html>Authelia sign-in</html>", {
					status: 403,
					headers: { "Content-Type": "text/html; charset=utf-8" },
				}),
			).listProjects(),
		).rejects.toMatchObject({
			code: "BAD_GATEWAY",
			message: expect.stringContaining("OPENPROJECT_INTERNAL_BASE_URL"),
		});
	});

	test("maps 401, 404, and network failures to clear TRPC errors", async () => {
		const unauthorized = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "bad",
			authType: "api_key",
			fetchImpl: async () => jsonResponse({}, 401),
		});
		await expect(unauthorized.listProjects()).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});

		const missing = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "oidc",
			fetchImpl: async () => jsonResponse({}, 404),
		});
		await expect(missing.getWorkPackage(999)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});

		const offline = createOpenProjectClient({
			baseUrl: "https://op.internal",
			token: "tok",
			authType: "api_key",
			fetchImpl: async () => {
				throw new TypeError("fetch failed");
			},
		});
		await expect(offline.listProjects()).rejects.toMatchObject({
			code: "BAD_GATEWAY",
			message: expect.stringContaining("unreachable"),
		});
	});

	test("maps extended work package fields from _embedded and _links href fallbacks", async () => {
		const client = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async () =>
				jsonResponse({
					id: 55,
					lockVersion: 6,
					subject: "Extended",
					startDate: "2026-12-01",
					dueDate: "2026-12-20",
					percentageDone: 40,
					createdAt: "2026-11-01T09:00:00Z",
					updatedAt: "2026-12-10T09:00:00Z",
					_embedded: {
						status: { id: 127, name: "In progress", isClosed: false },
						project: { id: 3, name: "Closo" },
						assignee: {
							id: 8,
							name: "Alice",
							avatar: "https://op.closo.io/a.png",
						},
						priority: { id: 88, name: "Обычное" },
						type: { id: 57, name: "Задача" },
					},
					_links: {
						status: { href: "/api/v3/statuses/127", title: "In progress" },
						responsible: { href: "/api/v3/users/9", title: "Bob" },
						version: { href: "/api/v3/versions/12", title: "Sprint 4" },
						parent: {
							href: "/api/v3/work_packages/10",
							title: "Epic: Onboarding",
						},
					},
				}),
		});
		const task = await client.getWorkPackage(55);
		expect(task).toMatchObject({
			id: 55,
			key: "OP-55",
			lockVersion: 6,
			status: { id: 127, name: "In progress", isClosed: false },
			assignee: {
				id: 8,
				name: "Alice",
				avatarUrl: "https://op.closo.io/a.png",
			},
			responsible: { id: 9, name: "Bob" },
			priority: { id: 88, name: "Обычное" },
			type: { id: 57, name: "Задача" },
			version: { id: 12, name: "Sprint 4" },
			parent: { id: 10, key: "OP-10", subject: "Epic: Onboarding" },
			startDate: "2026-12-01",
			dueDate: "2026-12-20",
			percentageDone: 40,
			createdAt: "2026-11-01T09:00:00Z",
		});
	});

	test("createWorkPackage resolves a default project type when none is given", async () => {
		const calls: Array<{ url: string; init?: RequestInit }> = [];
		const client = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async (url, init) => {
				calls.push({ url: String(url), init });
				if (String(url).includes("/projects/3/types")) {
					return jsonResponse({
						_embedded: {
							elements: [
								{ id: 61, name: "Эпик" },
								{ id: 57, name: "Задача" },
							],
						},
					});
				}
				return jsonResponse({
					id: 300,
					subject: "New task",
					_links: { type: { href: "/api/v3/types/57", title: "Задача" } },
				});
			},
		});
		const created = await client.createWorkPackage({
			projectId: 3,
			subject: "New task",
			description: "Body",
			dueDate: "2026-12-31",
		});
		expect(created.id).toBe(300);
		expect(calls[0]?.url).toContain("/api/v3/projects/3/types");
		expect(calls[1]?.url).toContain("/api/v3/projects/3/work_packages");
		expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
			subject: "New task",
			description: { raw: "Body" },
			dueDate: "2026-12-31",
			_links: { type: { href: "/api/v3/types/57" } },
		});
	});

	test("updateWorkPackage clears nullable links with null and maps 409 to CONFLICT", async () => {
		const sentBodies: unknown[] = [];
		const okClient = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async (_url, init) => {
				if (!init?.body)
					return jsonResponse({ id: 42, subject: "Task", lockVersion: 7 });
				sentBodies.push(JSON.parse(String(init?.body)));
				return jsonResponse({ id: 42, lockVersion: 8 });
			},
		});
		await okClient.updateWorkPackage(42, {
			lockVersion: 7,
			statusId: 2,
			assigneeId: null,
			responsibleId: null,
			dueDate: null,
			percentageDone: 75,
		});
		expect(sentBodies[0]).toEqual({
			lockVersion: 7,
			dueDate: null,
			percentageDone: 75,
			_links: {
				status: { href: "/api/v3/statuses/2" },
				assignee: null,
				responsible: null,
			},
		});

		const conflictClient = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async () =>
				jsonResponse({ errorIdentifier: "updateConflict" }, 409),
		});
		await expect(
			conflictClient.updateWorkPackage(42, { lockVersion: 1, statusId: 2 }),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("lists and normalizes work package activities", async () => {
		const client = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async () =>
				jsonResponse({
					total: 1,
					count: 1,
					_embedded: {
						elements: [
							{
								id: 900,
								comment: { raw: "LGTM" },
								details: [
									"Status changed from New to In progress",
									{ label: "Assignee", oldValue: "None", newValue: "Alice" },
									{ message: "Due date updated" },
								],
								createdAt: "2026-12-11T12:00:00Z",
								_links: {
									user: { href: "/api/v3/users/5", title: "Reviewer" },
								},
							},
						],
					},
				}),
		});
		const page = await client.listWorkPackageActivities(42, {
			page: 1,
			pageSize: 20,
		});
		expect(page).toEqual({
			total: 1,
			hasMore: false,
			items: [
				{
					id: 900,
					comment: "LGTM",
					details: [
						"Status changed from New to In progress",
						"Assignee: None → Alice",
						"Due date updated",
					],
					createdAt: "2026-12-11T12:00:00Z",
					user: { id: 5, name: "Reviewer" },
				},
			],
		});
	});

	test("downloads attachment content as base64 and enforces the size limit", async () => {
		const okClient = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async (url) => {
				if (String(url).endsWith("/attachments/7")) {
					return jsonResponse({
						id: 7,
						fileName: "spec.pdf",
						fileSize: 4,
						contentType: "application/pdf",
					});
				}
				return new Response(Buffer.from("spec"), {
					status: 200,
					headers: { "Content-Type": "application/pdf", "Content-Length": "4" },
				});
			},
		});
		expect(await okClient.getAttachmentContent(7)).toEqual({
			fileName: "spec.pdf",
			contentType: "application/pdf",
			base64: Buffer.from("spec").toString("base64"),
		});

		const largeClient = createOpenProjectClient({
			baseUrl: "https://op.closo.io",
			token: "tok",
			authType: "api_key",
			fetchImpl: async () =>
				jsonResponse({
					id: 8,
					fileName: "dump.bin",
					fileSize: 16 * 1024 * 1024,
				}),
		});
		await expect(largeClient.getAttachmentContent(8)).rejects.toMatchObject({
			code: "BAD_REQUEST",
			message: expect.stringContaining("15 MB"),
		});
	});
});

test("Closo features need a documented article before an individual or bulk completion", async () => {
	let description = "";
	const writes: string[] = [];
	const client = createOpenProjectClient({
		baseUrl: "https://op.closo.io",
		token: "test",
		authType: "api_key",
		fetchImpl: async (url, init) => {
			const path = new URL(String(url)).pathname;
			if (path.endsWith("/types"))
				return jsonResponse({
					_embedded: { elements: [{ id: 7, name: "Feature" }] },
				});
			if (path.endsWith("/statuses"))
				return jsonResponse({
					_embedded: { elements: [{ id: 9, name: "Done", isClosed: true }] },
				});
			if (init?.body) {
				const body = JSON.parse(String(init.body));
				description = body.description?.raw ?? description;
				writes.push(String(init.method));
			}
			return jsonResponse({
				id: 77,
				subject: "Export",
				description: { raw: description },
				lockVersion: 8,
				_links: { type: { href: "/api/v3/types/7", title: "Feature" } },
			});
		},
	});
	const current = await client.createWorkPackage({
		projectId: 4,
		typeId: 7,
		subject: "Export",
		description: "Context",
	});
	expect(description).toContain("Context");
	expect(description.match(/\[ \]/g)).toHaveLength(2);
	const close = { lockVersion: 8, statusId: 9 };
	await expect(client.updateWorkPackage(77, close)).rejects.toMatchObject({
		code: "BAD_REQUEST",
	});
	await expect(
		client.updateWorkPackage(77, close, current),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
	await expect(
		client.updateWorkPackage(77, { ...close, description: "" }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
	expect(writes).toEqual(["POST"]);
	await client.updateWorkPackage(77, {
		...close,
		description:
			recordAtlasArticle(description, "https://atlas.closo.io/#p-chat") ?? "",
	});
	expect(writes).toEqual(["POST", "PATCH"]);
});
