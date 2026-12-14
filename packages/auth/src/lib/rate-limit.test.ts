import { describe, expect, spyOn, test } from "bun:test";
import { createInvitationRateLimiter } from "./rate-limit";

describe("invitationRateLimit", () => {
	test("allows invitations when KV is not configured", async () => {
		expect(await createInvitationRateLimiter(null).limit("user-1")).toEqual({
			success: true,
		});
	});

	test("fails open and warns when Upstash throws", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const limiter = createInvitationRateLimiter({
				limit: async () => {
					throw new Error("upstash unreachable");
				},
			});
			expect(await limiter.limit("user-1")).toEqual({ success: true });
			expect(warn).toHaveBeenCalledTimes(1);
		} finally {
			warn.mockRestore();
		}
	});

	test("preserves the limiter decision when Upstash responds", async () => {
		const limiter = createInvitationRateLimiter({
			limit: async () => ({ success: false }),
		});
		expect(await limiter.limit("user-1")).toEqual({ success: false });
	});
});
