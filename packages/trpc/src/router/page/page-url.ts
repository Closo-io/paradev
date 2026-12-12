import { db } from "@superset/db/client";
import { organizationProfiles } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { env } from "../../env";

const POSITIVE_TTL_MS = 5 * 60_000;
const NEGATIVE_TTL_MS = 15_000;

const byOrg = new Map<string, { at: number; domain: string | null }>();
const byDomain = new Map<
	string,
	{ at: number; organizationId: string | null }
>();

export function pageUrl(slug: string, artifactDomain?: string | null): string {
	if (artifactDomain) return `https://${artifactDomain}/${slug}`;
	const base = (env.NEXT_PUBLIC_WEB_URL ?? "https://app.paradev.com").replace(
		/\/$/,
		"",
	);
	return `${base}/page/${slug}`;
}

export function clearArtifactDomainCache(organizationId?: string): void {
	if (!organizationId) {
		byOrg.clear();
		byDomain.clear();
		return;
	}
	const previous = byOrg.get(organizationId)?.domain;
	byOrg.delete(organizationId);
	if (previous) byDomain.delete(previous);
}

export async function getOrganizationArtifactDomain(
	organizationId: string,
): Promise<string | null> {
	const cached = byOrg.get(organizationId);
	if (
		cached &&
		Date.now() - cached.at < (cached.domain ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS)
	) {
		return cached.domain;
	}
	const row = await db.query.organizationProfiles.findFirst({
		where: eq(organizationProfiles.organizationId, organizationId),
		columns: { artifactDomain: true },
	});
	const domain = row?.artifactDomain ?? null;
	byOrg.set(organizationId, { at: Date.now(), domain });
	return domain;
}

export async function getOrganizationByArtifactHost(
	rawHost: string | null | undefined,
): Promise<string | null> {
	const host = rawHost
		?.trim()
		.toLowerCase()
		.replace(/:\d+$/, "")
		.replace(/\.$/, "");
	if (!host) return null;
	const cached = byDomain.get(host);
	if (
		cached &&
		Date.now() - cached.at <
			(cached.organizationId ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS)
	) {
		return cached.organizationId;
	}
	const row = await db.query.organizationProfiles.findFirst({
		where: eq(organizationProfiles.artifactDomain, host),
		columns: { organizationId: true },
	});
	const organizationId = row?.organizationId ?? null;
	byDomain.set(host, { at: Date.now(), organizationId });
	if (organizationId)
		byOrg.set(organizationId, { at: Date.now(), domain: host });
	return organizationId;
}

export function assertArtifactHostMatch(
	pageOrganizationId: string,
	hostOrganizationId: string | null,
): boolean {
	return (
		hostOrganizationId === null || pageOrganizationId === hostOrganizationId
	);
}
