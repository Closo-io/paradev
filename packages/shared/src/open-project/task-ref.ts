export interface OpenProjectTaskRef {
	id: number;
	key: string;
}

const OP_TASK_PATTERN = /\bOP-(\d+)\b/i;
const HASH_TASK_PATTERN = /(?:^|[\s([{:])#(\d+)\b/;

export function formatOpenProjectTaskKey(id: number): string {
	return `OP-${id}`;
}

export function extractOpenProjectTaskRef(
	text: string | null | undefined,
): OpenProjectTaskRef | null {
	if (!text) return null;
	const opMatch = OP_TASK_PATTERN.exec(text);
	if (opMatch?.[1]) {
		const id = Number.parseInt(opMatch[1], 10);
		return { id, key: formatOpenProjectTaskKey(id) };
	}
	const hashMatch = HASH_TASK_PATTERN.exec(text);
	if (hashMatch?.[1]) {
		const id = Number.parseInt(hashMatch[1], 10);
		return { id, key: formatOpenProjectTaskKey(id) };
	}
	return null;
}

export function slugifyOpenProjectBranch(
	id: number,
	title: string,
	maxLength = 60,
): string {
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, Math.max(1, maxLength - `OP-${id}-`.length))
		.replace(/-+$/g, "");
	return slug ? `OP-${id}-${slug}` : `OP-${id}`;
}
