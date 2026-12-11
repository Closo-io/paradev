export interface PrCommentContext {
	taskId: number;
	prTitle: string;
	prUrl?: string;
	branch?: string;
	baseBranch?: string;
	files?: readonly string[];
	commits?: readonly string[];
}

export function buildFallbackPrComment(context: PrCommentContext): string {
	const lines = [
		`Opened pull request **${context.prTitle}**${context.prUrl ? ` (${context.prUrl})` : ""} for OP-${context.taskId}.`,
	];
	if (context.branch && context.baseBranch) {
		lines.push(
			`Branch \`${context.branch}\` merges into \`${context.baseBranch}\`.`,
		);
	}
	if (context.files && context.files.length > 0) {
		const preview = context.files
			.slice(0, 5)
			.map((file) => `\`${file}\``)
			.join(", ");
		const extra =
			context.files.length > 5 ? ` (+${context.files.length - 5} more)` : "";
		lines.push(`Changed ${context.files.length} file(s): ${preview}${extra}.`);
	}
	lines.push("Ready for review.");
	return lines.join("\n\n");
}

export function buildPrDraftPrompt(context: PrCommentContext): string {
	const files = (context.files ?? []).slice(0, 30).join("\n");
	const commits = (context.commits ?? []).slice(0, 10).join("\n");
	return [
		`Write a concise 2-4 sentence pull request comment for OpenProject work package OP-${context.taskId}.`,
		"Summarize what changed and why, based only on the facts below. Output plain text or light Markdown without headings or preamble.",
		`PR title: ${context.prTitle}`,
		context.prUrl ? `PR URL: ${context.prUrl}` : "",
		context.branch
			? `Branch: ${context.branch} -> ${context.baseBranch ?? ""}`
			: "",
		commits ? `Commits:\n${commits}` : "",
		files ? `Changed files:\n${files}` : "",
	]
		.filter(Boolean)
		.join("\n");
}
