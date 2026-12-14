import { describe, expect, test } from "bun:test";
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
});
