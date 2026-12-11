export const DEFAULT_SSO_ISSUER = "https://auth.closo.io";

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function normalizeSsoIssuer(raw: string): string | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;

	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return null;
	}

	const isLoopback = LOOPBACK_HOSTNAMES.has(url.hostname);
	if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
		return null;
	}
	if (url.username || url.password || url.search || url.hash) return null;

	return url.toString().replace(/\/+$/, "");
}

export function ssoLastUsedMethod(issuer: string): string {
	return `sso:${issuer}`;
}

export function parseSsoLastUsedMethod(
	value: string | null,
): { issuer: string } | null {
	if (!value?.startsWith("sso:")) return null;
	const issuer = normalizeSsoIssuer(value.slice("sso:".length));
	return issuer ? { issuer } : null;
}
