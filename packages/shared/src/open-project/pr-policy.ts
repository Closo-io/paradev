import type { OrganizationOpenProjectConfig } from "./schema";
import {
	extractOpenProjectTaskRef,
	formatOpenProjectTaskKey,
} from "./task-ref";

export type OpenProjectPrPolicy = Pick<
	OrganizationOpenProjectConfig,
	"requireTaskLink" | "prTitleTemplate" | "requireTaskComment"
>;

export type PrPolicyViolation =
	| "missing_task"
	| "template_mismatch"
	| "missing_comment";

export interface PrPolicyInput {
	title: string;
	branch?: string | null;
	body?: string | null;
	openProjectComment?: string | null;
}

export type PrPolicyResult =
	| { ok: true; taskId: number | null }
	| { ok: false; violation: PrPolicyViolation; taskId: number | null };

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function applyPrTitleTemplate(
	template: string,
	values: { taskId: number; description: string; env: string },
): string {
	const normalized = template.replace(/OP-\{task\}/g, "{task}");
	const slug = values.description
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 50)
		.replace(/-+$/g, "");
	return normalized
		.replaceAll("{task}", formatOpenProjectTaskKey(values.taskId))
		.replaceAll("{id}", String(values.taskId))
		.replaceAll("{description}", slug || "update")
		.replaceAll("{env}", values.env);
}

export function matchesPrTitleTemplate(
	template: string,
	title: string,
	taskId: number,
): boolean {
	const normalized = template.replace(/OP-\{task\}/g, "{task}");
	const parts = normalized.split(/(\{task\}|\{id\}|\{description\}|\{env\})/g);
	const pattern = parts
		.map((part) => {
			if (part === "{task}") return "(?:OP-)?(\\d+)";
			if (part === "{id}") return "(\\d+)";
			if (part === "{description}") return "[a-z0-9][a-z0-9-]*";
			if (part === "{env}") return "[^\\s()]+";
			return escapeRegExp(part);
		})
		.join("");
	const match = new RegExp(`^${pattern}$`, "i").exec(title.trim());
	if (!match) return false;
	return match.slice(1).every((captured) => Number(captured) === taskId);
}

export function evaluateOpenProjectPrPolicy(
	policy: OpenProjectPrPolicy,
	input: PrPolicyInput,
): PrPolicyResult {
	if (!policy.requireTaskLink && !policy.requireTaskComment) {
		return { ok: true, taskId: null };
	}

	const taskRef =
		extractOpenProjectTaskRef(input.title) ??
		extractOpenProjectTaskRef(input.branch);
	const taskId = taskRef?.id ?? null;

	if (policy.requireTaskLink) {
		if (taskId === null) {
			return { ok: false, violation: "missing_task", taskId: null };
		}
		if (
			policy.prTitleTemplate &&
			!matchesPrTitleTemplate(policy.prTitleTemplate, input.title, taskId)
		) {
			return { ok: false, violation: "template_mismatch", taskId };
		}
	}

	if (policy.requireTaskComment && !input.openProjectComment?.trim()) {
		return { ok: false, violation: "missing_comment", taskId };
	}

	return { ok: true, taskId };
}
