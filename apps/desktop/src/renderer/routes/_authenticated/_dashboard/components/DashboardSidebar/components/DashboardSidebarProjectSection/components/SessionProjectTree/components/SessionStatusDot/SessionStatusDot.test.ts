import { describe, expect, test } from "bun:test";
import { sessionLeadKind } from "./SessionStatusDot";

describe("sessionLeadKind", () => {
	test("maps live chat states to sidebar lead indicators", () => {
		expect(
			sessionLeadKind({
				status: "running",
				live: true,
				closedByUser: false,
				closedAt: 0,
			}),
		).toBe("working");
		expect(
			sessionLeadKind({
				status: "awaiting_input",
				live: true,
				closedByUser: false,
				closedAt: 0,
			}),
		).toBe("permission");
		expect(
			sessionLeadKind({
				status: "dead",
				live: true,
				closedByUser: false,
				closedAt: 0,
			}),
		).toBe("failed");
		expect(
			sessionLeadKind({
				status: "dead",
				live: false,
				closedByUser: true,
				closedAt: 1,
			}),
		).toBe("idle");
		expect(
			sessionLeadKind({
				status: "idle",
				live: true,
				closedByUser: false,
				closedAt: 0,
			}),
		).toBe("idle");
	});
});
