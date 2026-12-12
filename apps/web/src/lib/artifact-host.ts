const RESERVED_PREFIXES = [
	"/page",
	"/api",
	"/trpc",
	"/auth",
	"/_next",
	"/sign-in",
	"/sign-up",
	"/account-pending-deletion",
	"/accept-invitation",
	"/cli",
	"/settings",
	"/integrations",
	"/oauth",
	"/internal",
	"/design",
	"/agents",
	"/robots.txt",
	"/.well-known",
] as const;

const HOST_CACHE_TTL_MS = 60_000;
const hostCache = new Map<string, { at: number; orgId: string | null }>();

export function normalizeRequestHost(
	rawHost: string | null | undefined,
): string | null {
	if (!rawHost) return null;
	const host = rawHost
		.trim()
		.toLowerCase()
		.replace(/:\d+$/, "")
		.replace(/\.$/, "");
	return host || null;
}

export function artifactPageRewritePath(pathname: string): string | null {
	if (
		RESERVED_PREFIXES.some(
			(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
		)
	) {
		return null;
	}
	const match = /^\/([a-z0-9][a-z0-9-]{0,199})$/.exec(pathname);
	return match?.[1] ? `/page/${match[1]}` : null;
}

export async function findArtifactOrganizationId(
	rawHost: string | null | undefined,
): Promise<string | null> {
	const host = normalizeRequestHost(rawHost);
	if (!host) return null;
	try {
		const webHost = normalizeRequestHost(process.env.NEXT_PUBLIC_WEB_URL ?? "");
		if (host === webHost || host === "localhost" || host === "127.0.0.1") {
			return null;
		}
	} catch {
		// Keep the host check strict when NEXT_PUBLIC_WEB_URL is unset.
	}

	const cached = hostCache.get(host);
	if (cached && Date.now() - cached.at < HOST_CACHE_TTL_MS) {
		return cached.orgId;
	}
	const { db } = await import("@superset/db/client");
	const row = await db.query.organizationProfiles.findFirst({
		where: (table, operators) => operators.eq(table.artifactDomain, host),
		columns: { organizationId: true },
	});
	const orgId = row?.organizationId ?? null;
	hostCache.set(host, { at: Date.now(), orgId });
	return orgId;
}
