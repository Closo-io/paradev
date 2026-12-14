export type SidebarActivity = "calm" | "active" | "attention";

export type DirectorStatus =
	| "calm"
	| "working"
	| "thinking"
	| "waiting"
	| "plan_ready";

export type ProjectLeadStatus =
	| "unassigned"
	| "idle"
	| "working"
	| "waiting"
	| "report_ready";

export interface DirectorOverviewSlice {
	status: DirectorStatus;
	waitingCount: number;
	runningCount: number;
}

export function resolveSidebarActivity(input: {
	attentionCount: number;
	runningCount: number;
}): SidebarActivity {
	if (input.attentionCount > 0) return "attention";
	if (input.runningCount > 0) return "active";
	return "calm";
}

export type DirectorPresentation =
	| { kind: "in_the_loop" }
	| { kind: "working"; count: number }
	| { kind: "thinking" }
	| { kind: "waiting"; count: number }
	| { kind: "plan_ready" };

export function resolveDirectorPresentation(
	director: DirectorOverviewSlice | null | undefined,
): DirectorPresentation {
	if (!director) return { kind: "in_the_loop" };
	switch (director.status) {
		case "working":
			return { kind: "working", count: Math.max(1, director.runningCount) };
		case "thinking":
			return { kind: "thinking" };
		case "waiting":
			return { kind: "waiting", count: Math.max(1, director.waitingCount) };
		case "plan_ready":
			return { kind: "plan_ready" };
		default:
			return { kind: "in_the_loop" };
	}
}

export type ProjectLeadPresentation =
	| { kind: "assign" }
	| { kind: "ready" }
	| { kind: "working"; count: number }
	| { kind: "waiting" }
	| { kind: "report_ready" };

export function resolveProjectLeadPresentation(input: {
	leadSessionId: string | null;
	leadStatus?: ProjectLeadStatus;
	runningCount?: number;
}): ProjectLeadPresentation {
	if (!input.leadSessionId || input.leadStatus === "unassigned") {
		return { kind: "assign" };
	}
	switch (input.leadStatus) {
		case "working":
			return { kind: "working", count: Math.max(1, input.runningCount ?? 1) };
		case "waiting":
			return { kind: "waiting" };
		case "report_ready":
			return { kind: "report_ready" };
		default:
			return { kind: "ready" };
	}
}

const ATTENTION_CODE_PATTERN = /\bOP-\d+\b|#\d+\b/i;

export function extractAttentionCode(title: string): string | null {
	const match = ATTENTION_CODE_PATTERN.exec(title);
	return match ? match[0].toUpperCase() : null;
}

export function isMissingHostProcedureError(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const code = (error as { data?: { code?: unknown } }).data?.code;
	if (code === "NOT_FOUND") return true;
	const message =
		typeof (error as { message?: unknown }).message === "string"
			? (error as { message: string }).message
			: "";
	return /no procedure found|not found on path|404/i.test(message);
}
