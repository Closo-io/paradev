import { describe, expect, test } from "bun:test";
import { fetchOrgActivitySummaries } from "./org-activity-summaries";

describe("fetchOrgActivitySummaries", () => {
	test("queries each running host over loopback and defaults completed fields for older hosts", async () => {
		const seen: Array<{ url: string; auth: string | null }> = [];
		const result = await fetchOrgActivitySummaries(
			[
				{ organizationId: "org-a", port: 41001, secret: "s1" },
				{ organizationId: "org-b", port: 41002, secret: "s2" },
			],
			{
				fetchImpl: (async (input, init) => {
					seen.push({
						url: String(input),
						auth: new Headers(init?.headers).get("Authorization"),
					});
					if (String(input).includes("41002")) {
						return new Response("boom", { status: 500 });
					}
					return Response.json({
						result: {
							data: {
								json: {
									running: 2,
									needsInput: 1,
									attention: true,
									firstAttentionSessionId: "chat-1",
								},
							},
						},
					});
				}) as typeof fetch,
			},
		);

		expect(seen).toEqual([
			{
				url: "http://127.0.0.1:41001/trpc/sessions/activitySummary",
				auth: "Bearer s1",
			},
			{
				url: "http://127.0.0.1:41002/trpc/sessions/activitySummary",
				auth: "Bearer s2",
			},
		]);
		expect(result).toEqual({
			"org-a": {
				running: 2,
				needsInput: 1,
				attention: true,
				completed: 0,
				firstAttentionSessionId: "chat-1",
				firstCompletedSessionId: null,
			},
		});
	});

	test("returns an empty map when no hosts are running", async () => {
		expect(await fetchOrgActivitySummaries([])).toEqual({});
	});
});
