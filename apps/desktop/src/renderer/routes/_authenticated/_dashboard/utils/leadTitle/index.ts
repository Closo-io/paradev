// Keep stored transcripts and manual titles untouched.
export function leadTitle(title: string, label: string) {
	return title.replace(
		/^(?:Руководитель|Техлид|Project lead|Лид-агент) — /u,
		() => `${label} — `,
	);
}
