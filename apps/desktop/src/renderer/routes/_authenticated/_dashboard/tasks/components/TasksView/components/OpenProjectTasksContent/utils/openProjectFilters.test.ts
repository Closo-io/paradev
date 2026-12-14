import { describe, expect, test } from "bun:test";
import {
	assigneeFilterToQuery,
	isOpenProjectTaskOverdue,
	statusFilterToQuery,
} from "./openProjectFilters";

describe("openProjectFilters", () => {
	test("maps status and assignee filters to OpenProject v3 query values", () => {
		expect(statusFilterToQuery("all")).toBe("");
		expect(statusFilterToQuery("open")).toBe("open");
		expect(statusFilterToQuery("closed")).toBe("closed");
		expect(statusFilterToQuery("status:127")).toBe("127");

		expect(assigneeFilterToQuery("all")).toBe("");
		expect(assigneeFilterToQuery("me")).toBe("me");
		expect(assigneeFilterToQuery("unassigned")).toBe("unassigned");
		expect(assigneeFilterToQuery("user:42")).toBe("42");
	});

	test("detects overdue open tasks only", () => {
		const now = new Date("2026-12-14T12:00:00");
		expect(isOpenProjectTaskOverdue("2026-12-13", false, now)).toBe(true);
		expect(isOpenProjectTaskOverdue("2026-12-13", true, now)).toBe(false);
		expect(isOpenProjectTaskOverdue("2026-12-14", false, now)).toBe(false);
		expect(isOpenProjectTaskOverdue(null, false, now)).toBe(false);
	});
});
