export interface RunnableTask {
	id?: string | null;
	slug: string;
	title: string;
	description?: string | null;
	branch?: string | null;
}

export function synthesizeTaskPrompt(task: RunnableTask): string {
	const header = `${task.slug}: ${task.title}`;
	const body = task.description?.trim();
	return body ? `${header}\n\n${body}` : header;
}

export function combineTaskPrompt(
	tasks: readonly RunnableTask[],
	header: string,
	maxLength = 20_000,
): string {
	let prompt = header.trim();
	for (let index = 0; index < tasks.length; index++) {
		const task = tasks[index];
		if (!task) continue;
		const title = task.title.trim() || task.slug;
		const body = task.description?.trim();
		const block = body
			? `${index + 1}. ${title}\n${body}`
			: `${index + 1}. ${title}`;
		const candidate = `${prompt}\n\n${block}`;
		if (candidate.length > maxLength) {
			const remaining = maxLength - prompt.length - 2;
			if (remaining > 80) {
				prompt = `${prompt}\n\n${block.slice(0, remaining - 1).trimEnd()}…`;
			}
			break;
		}
		prompt = candidate;
	}
	return prompt.slice(0, maxLength);
}

export function combinedWorkspaceName(tasks: readonly RunnableTask[]): string {
	const first = tasks[0];
	if (!first) return "";
	const base = first.title.trim() || first.slug;
	return tasks.length > 1
		? `${base} (+${tasks.length - 1})`.slice(0, 120)
		: base.slice(0, 120);
}

export function combinedWorkspaceBranch(
	tasks: readonly RunnableTask[],
): string {
	const first = tasks[0];
	if (first?.branch?.trim()) return first.branch.trim();
	const ids = tasks
		.map((task) => task.slug.match(/(\d+)/)?.[1])
		.filter((id): id is string => Boolean(id))
		.slice(0, 4);
	return ids.length > 0 ? `op-batch-${ids.join("-")}` : "batch-tasks";
}
