const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/;

export function normalizeArtifactDomain(raw: string): string | null {
	const trimmed = raw.trim().toLowerCase().replace(/\.+$/, "");
	if (!trimmed) return null;
	if (/^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) || /[/?#@:\s]/.test(trimmed)) {
		return null;
	}
	if (trimmed.length > 253 || IPV4_PATTERN.test(trimmed)) return null;
	if (trimmed.includes(":") || trimmed.startsWith("[")) return null;
	const labels = trimmed.split(".");
	if (labels.length < 2 || labels.some((label) => !LABEL_PATTERN.test(label))) {
		return null;
	}
	const tld = labels.at(-1) as string;
	if (!/^[a-z]{2,63}$/.test(tld)) return null;
	return trimmed;
}

export function isValidArtifactDomain(raw: string): boolean {
	return normalizeArtifactDomain(raw) !== null;
}
