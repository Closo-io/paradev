import { Redis } from "@upstash/redis";
import { env } from "../../../env";

export const billingRedis: Redis | null =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? new Redis({
				url: env.KV_REST_API_URL,
				token: env.KV_REST_API_TOKEN,
			})
		: null;

/** For a cache read that has a fallback: one try, then give up at the deadline. */
export function cacheReadRedis(
	timeoutMs: number,
	config: { url?: string; token?: string } = {},
): Redis | null {
	const url = config.url ?? env.KV_REST_API_URL;
	const token = config.token ?? env.KV_REST_API_TOKEN;
	if (!url || !token) return null;
	return new Redis({
		url,
		token,
		retry: { retries: 0 },
		signal: () => AbortSignal.timeout(timeoutMs),
	});
}
