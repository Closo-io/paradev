import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "../env";

const redis =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? new Redis({
				url: env.KV_REST_API_URL,
				token: env.KV_REST_API_TOKEN,
			})
		: null;

export function createInvitationRateLimiter(
	limiter: { limit: (key: string) => Promise<{ success: boolean }> } | null,
) {
	return {
		async limit(key: string): Promise<{ success: boolean }> {
			if (!limiter) return { success: true };
			try {
				return await limiter.limit(key);
			} catch (error) {
				console.warn(
					"[auth/rate-limit] invitation rate limit unavailable:",
					error,
				);
				return { success: true };
			}
		},
	};
}

// 10 invitations per hour per user; fail open when KV is unset or unreachable.
export const invitationRateLimit = createInvitationRateLimiter(
	redis
		? new Ratelimit({
				redis,
				limiter: Ratelimit.slidingWindow(10, "1 h"),
				prefix: "ratelimit:invitation",
			})
		: null,
);
