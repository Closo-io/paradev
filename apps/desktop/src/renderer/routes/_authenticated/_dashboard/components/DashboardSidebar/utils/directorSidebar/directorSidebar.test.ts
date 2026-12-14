import { describe, expect, test } from "bun:test";
import {
	extractAttentionCode,
	isMissingHostProcedureError,
	resolveDirectorPresentation,
	resolveProjectLeadPresentation,
	resolveSidebarActivity,
} from "./directorSidebar";

describe("directorSidebar", () => {
	test("resolves ambient gradient activity from attention and running counts", () => {
		expect(resolveSidebarActivity({ attentionCount: 0, runningCount: 0 })).toBe(
			"calm",
		);
		expect(resolveSidebarActivity({ attentionCount: 0, runningCount: 2 })).toBe(
			"active",
		);
		expect(resolveSidebarActivity({ attentionCount: 1, runningCount: 2 })).toBe(
			"attention",
		);
	});

	test("maps director overview states to quiet labels", () => {
		expect(resolveDirectorPresentation(null)).toEqual({ kind: "in_the_loop" });
		expect(
			resolveDirectorPresentation({
				status: "working",
				runningCount: 2,
				waitingCount: 0,
			}),
		).toEqual({ kind: "working", count: 2 });
		expect(
			resolveDirectorPresentation({
				status: "thinking",
				runningCount: 1,
				waitingCount: 0,
			}),
		).toEqual({ kind: "thinking" });
		expect(
			resolveDirectorPresentation({
				status: "waiting",
				runningCount: 0,
				waitingCount: 2,
			}),
		).toEqual({ kind: "waiting", count: 2 });
		expect(
			resolveDirectorPresentation({
				status: "plan_ready",
				runningCount: 0,
				waitingCount: 0,
			}),
		).toEqual({ kind: "plan_ready" });
	});

	test("maps project lead states and falls back to assign when no lead exists", () => {
		expect(resolveProjectLeadPresentation({ leadSessionId: null })).toEqual({
			kind: "assign",
		});
		expect(
			resolveProjectLeadPresentation({
				leadSessionId: "s1",
				leadStatus: "idle",
			}),
		).toEqual({ kind: "ready" });
		expect(
			resolveProjectLeadPresentation({
				leadSessionId: "s1",
				leadStatus: "working",
				runningCount: 3,
			}),
		).toEqual({ kind: "working", count: 3 });
		expect(
			resolveProjectLeadPresentation({
				leadSessionId: "s1",
				leadStatus: "report_ready",
			}),
		).toEqual({ kind: "report_ready" });
	});

	test("extracts task codes from attention titles and detects missing host procedures", () => {
		expect(extractAttentionCode("OP-51: Подтвердить образец")).toBe("OP-51");
		expect(extractAttentionCode("Протокол KNIT · #1071")).toBe("#1071");
		expect(extractAttentionCode("Обычная сессия")).toBeNull();
		expect(
			isMissingHostProcedureError({
				data: { code: "NOT_FOUND" },
				message: "No procedure found on path",
			}),
		).toBe(true);
		expect(isMissingHostProcedureError(new Error("Network down"))).toBe(false);
	});
});
