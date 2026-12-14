import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	classifyKimiToken,
	fetchKimiAccounts,
	KIMI_EXPIRED_TOKEN_DETAIL,
	KIMI_STALE_TOKEN_DETAIL,
	parseKimiUsages,
} from "./kimi-quota";

const home = mkdtempSync(join(tmpdir(), "kimi-quota-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));

describe("classifyKimiToken", () => {
	const now = Date.parse("2026-12-14T12:00:00Z");

	test("is live before expiry, stale with a refresh token, expired without", () => {
		expect(classifyKimiToken({ expires_at: now / 1000 + 600 }, now)).toBe(
			"live",
		);
		expect(
			classifyKimiToken(
				{ expires_at: now / 1000 - 10, refresh_token: "r" },
				now,
			),
		).toBe("token_stale");
		expect(classifyKimiToken({ expires_at: now / 1000 - 10 }, now)).toBe(
			"token_expired",
		);
	});
});

describe("parseKimiUsages", () => {
	test("maps snake_case and camelCase ratios, resets, and extra usage", () => {
		const snake = parseKimiUsages({
			usages: {
				limit_5h: { used_ratio: 0.3969, reset_time: "2027-01-01T00:00:00Z" },
				limit_month_total: {
					used_ratio: 0.05,
					reset_time: "2027-02-01T00:00:00Z",
				},
			},
			extraUsage: {
				monthlyChargeLimitEnabled: false,
				monthlyChargeLimitCents: 5000,
				monthlyUsedCents: 120,
			},
		});
		expect(snake.windows).toEqual([
			{
				id: "five_hour",
				label: "Session (5h)",
				usedPercent: 39.69,
				resetsAt: new Date("2027-01-01T00:00:00Z"),
			},
			{
				id: "monthly",
				label: "Monthly",
				usedPercent: 5,
				resetsAt: new Date("2027-02-01T00:00:00Z"),
			},
		]);
		expect(snake.extraUsage).toEqual({ usedCents: 120, limitCents: 0 });

		const camel = parseKimiUsages({
			usages: {
				limit5h: { usedRatio: 39.69 },
				limit7d: { usedRatio: 120, resetAt: 1_800_000_000 },
			},
		});
		expect(camel.windows[0]?.usedPercent).toBe(39.69);
		expect(camel.windows[1]).toEqual({
			id: "seven_day",
			label: "Weekly",
			usedPercent: 100,
			resetsAt: new Date(1_800_000_000_000),
		});
		expect(camel.extraUsage).toBeNull();
	});
});

describe("fetchKimiAccounts", () => {
	test("returns [] without credentials and never refreshes stale tokens", async () => {
		expect(await fetchKimiAccounts({ home })).toEqual([]);
		mkdirSync(join(home, "credentials"), { recursive: true });
		writeFileSync(
			join(home, "credentials", "kimi-code-env-test.json"),
			JSON.stringify({
				access_token: "expired-access",
				refresh_token: "refresh-only-kimi-can-use",
				expires_at: 1,
			}),
		);
		const [account] = await fetchKimiAccounts({ home, now: 1_800_000_000_000 });
		expect(account).toMatchObject({
			agent: "kimi",
			status: "token_stale",
			statusDetail: KIMI_STALE_TOKEN_DETAIL,
			windows: [],
		});
	});

	test("fetches /usages and /me over the global endpoint without exposing tokens", async () => {
		writeFileSync(join(home, "region"), "global\n");
		writeFileSync(
			join(home, "credentials", "kimi-code-env-test.json"),
			JSON.stringify({
				access_token: "live-access",
				expires_at: 1_900_000_000,
			}),
		);
		const calls: string[] = [];
		const accounts = await fetchKimiAccounts({
			home,
			fetchImpl: (async (input, init) => {
				const url = String(input);
				calls.push(url);
				expect(new Headers(init?.headers).get("Authorization")).toBe(
					"Bearer live-access",
				);
				if (url.endsWith("/usages")) {
					return Response.json({
						usages: {
							limit_5h: {
								used_ratio: 0.25,
								reset_time: "2027-01-01T00:00:00Z",
							},
						},
					});
				}
				return Response.json({
					email: "dev@example.com",
					nickname: "Dev",
					user_level_name: "Max",
				});
			}) as typeof fetch,
		});
		expect(calls).toEqual([
			"https://api.kimi.ai/coding/v1/usages",
			"https://api.kimi.ai/coding/v1/me",
		]);
		expect(accounts[0]).toMatchObject({
			agent: "kimi",
			status: "ok",
			email: "dev@example.com",
			label: "Dev",
			plan: "Max",
			windows: [{ id: "five_hour", usedPercent: 25 }],
		});
		expect(JSON.stringify(accounts)).not.toContain("live-access");
	});

	test("maps HTTP 401 to token_expired", async () => {
		const accounts = await fetchKimiAccounts({
			home,
			fetchImpl: (async () =>
				new Response("unauthorized", {
					status: 401,
				})) as unknown as typeof fetch,
		});
		expect(accounts[0]).toMatchObject({
			status: "token_expired",
			statusDetail: KIMI_EXPIRED_TOKEN_DETAIL,
		});
	});
});
