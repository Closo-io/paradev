import { randomUUID } from "node:crypto";
import type { OrganizationRole } from "@superset/shared/auth";
import { secretsKeyConfigured } from "@superset/shared/secret-box";
import {
	encryptSsoClientSecret,
	getEnvSsoCredentials,
	type ResolvedSsoProvider,
	resolveSsoProviderByIssuer,
} from "./providers";
import {
	extractSsoGroups,
	isOrganizationRole,
	mapSsoGroupsToExplicitRole,
} from "./roles";

interface PendingSsoLogin {
	issuer: string;
	groups: string[];
	expiresAt: number;
}

const PENDING_LOGIN_TTL_MS = 5 * 60 * 1000;
const pendingLogins = new Map<string, PendingSsoLogin>();

export function recordSsoLogin(input: {
	email: string;
	issuer: string;
	profile: Record<string, unknown>;
}): void {
	pendingLogins.set(input.email.toLowerCase(), {
		issuer: input.issuer,
		groups: extractSsoGroups(input.profile),
		expiresAt: Date.now() + PENDING_LOGIN_TTL_MS,
	});
}

export function peekSsoLogin(email: string): PendingSsoLogin | undefined {
	const key = email.toLowerCase();
	const entry = pendingLogins.get(key);
	if (!entry) return undefined;
	if (entry.expiresAt < Date.now()) {
		pendingLogins.delete(key);
		return undefined;
	}
	return entry;
}

export function clearSsoLogin(email: string): void {
	pendingLogins.delete(email.toLowerCase());
}

export type SsoAddMember = (input: {
	organizationId: string;
	userId: string;
	role: OrganizationRole;
}) => Promise<unknown>;

export interface SyncSsoMembershipDeps {
	resolveProvider: (issuer: string) => Promise<ResolvedSsoProvider | null>;
	findMember: (
		organizationId: string,
		userId: string,
	) => Promise<{ id: string; role: string } | undefined>;
	updateMemberRole: (memberId: string, role: OrganizationRole) => Promise<void>;
	findDomainOrg: (domain: string) => Promise<{ id: string } | undefined>;
	findFirstOrg: () => Promise<{ id: string } | undefined>;
	seedEnvProvider: (input: {
		issuer: string;
		clientId: string;
		clientSecret: string;
		organizationId: string;
		roleMapping: Record<string, OrganizationRole>;
		defaultRole: OrganizationRole;
	}) => Promise<void>;
	setLastActiveOrganization: (
		userId: string,
		organizationId: string,
	) => Promise<void>;
}

const defaultDeps: SyncSsoMembershipDeps = {
	resolveProvider: resolveSsoProviderByIssuer,
	findMember: async (organizationId, userId) => {
		const [{ db }, { members }, { and, eq }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
			import("drizzle-orm"),
		]);
		return db.query.members.findFirst({
			where: and(
				eq(members.organizationId, organizationId),
				eq(members.userId, userId),
			),
			columns: { id: true, role: true },
		});
	},
	updateMemberRole: async (memberId, role) => {
		const [{ db }, { members }, { eq }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
			import("drizzle-orm"),
		]);
		await db.update(members).set({ role }).where(eq(members.id, memberId));
	},
	findDomainOrg: async (domain) => {
		const [{ db }, { organizations }, { sql }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
			import("drizzle-orm"),
		]);
		return db.query.organizations.findFirst({
			where: sql`${organizations.allowedDomains} @> ARRAY[${domain}]::text[]`,
			columns: { id: true },
		});
	},
	findFirstOrg: async () => {
		const [{ db }, { organizations }, { asc }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
			import("drizzle-orm"),
		]);
		return db.query.organizations.findFirst({
			columns: { id: true },
			orderBy: asc(organizations.createdAt),
		});
	},
	seedEnvProvider: async (input) => {
		if (!secretsKeyConfigured()) return;
		const [{ db }, { organizationSsoProviders }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
		]);
		const id = randomUUID();
		await db
			.insert(organizationSsoProviders)
			.values({
				id,
				issuer: input.issuer,
				clientId: input.clientId,
				encryptedClientSecret: encryptSsoClientSecret(input.clientSecret, {
					id,
					issuer: input.issuer,
					organizationId: input.organizationId,
				}),
				organizationId: input.organizationId,
				roleMapping: input.roleMapping,
				defaultRole: input.defaultRole,
			})
			.onConflictDoNothing({ target: organizationSsoProviders.issuer });
	},
	setLastActiveOrganization: async (userId, organizationId) => {
		const [{ db }, { users }, { eq }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
			import("drizzle-orm"),
		]);
		await db
			.update(users)
			.set({ lastActiveOrganizationId: organizationId })
			.where(eq(users.id, userId));
	},
};

export async function resolveSsoOrganizationId(
	userEmail: string,
	configuredOrganizationId: string | null,
	deps: Pick<
		SyncSsoMembershipDeps,
		"findDomainOrg" | "findFirstOrg"
	> = defaultDeps,
): Promise<string | null> {
	if (configuredOrganizationId) return configuredOrganizationId;

	const domain = userEmail.split("@")[1]?.toLowerCase();
	if (domain) {
		const domainOrg = await deps.findDomainOrg(domain);
		if (domainOrg) return domainOrg.id;
	}

	const firstOrg = await deps.findFirstOrg();
	return firstOrg?.id ?? null;
}

export async function syncSsoMembership(
	input: {
		userId: string;
		userEmail: string;
		issuer: string;
		groups: readonly string[];
	},
	addMember: SsoAddMember,
	deps: SyncSsoMembershipDeps = defaultDeps,
): Promise<{ organizationId: string; role: OrganizationRole } | null> {
	const provider = await deps.resolveProvider(input.issuer);
	if (!provider) return null;

	const organizationId = await resolveSsoOrganizationId(
		input.userEmail,
		provider.organizationId,
		deps,
	);
	if (!organizationId) return null;

	const explicitRole = mapSsoGroupsToExplicitRole(
		input.groups,
		provider.roleMapping,
	);
	const fallbackRole = isOrganizationRole(provider.defaultRole)
		? provider.defaultRole
		: "member";

	const existingMember = await deps.findMember(organizationId, input.userId);
	let role: OrganizationRole;
	if (existingMember) {
		const currentRole = isOrganizationRole(existingMember.role)
			? existingMember.role
			: null;
		role = explicitRole ?? currentRole ?? fallbackRole;
		if (role !== existingMember.role) {
			await deps.updateMemberRole(existingMember.id, role);
		}
	} else {
		role = explicitRole ?? fallbackRole;
		try {
			await addMember({ organizationId, userId: input.userId, role });
		} catch (error) {
			console.error(
				`[sso] Failed to add user ${input.userId} to org ${organizationId}:`,
				error,
			);
			const memberAfterError = await deps.findMember(
				organizationId,
				input.userId,
			);
			if (!memberAfterError) return null;
		}
	}

	if (provider.organizationId === null && secretsKeyConfigured()) {
		const envSeed = getEnvSsoCredentials();
		if (envSeed && envSeed.issuer === provider.issuer) {
			await deps.seedEnvProvider({
				issuer: envSeed.issuer,
				clientId: envSeed.clientId,
				clientSecret: envSeed.clientSecret,
				organizationId,
				roleMapping: envSeed.roleMapping,
				defaultRole: envSeed.defaultRole,
			});
		}
	}

	await deps.setLastActiveOrganization(input.userId, organizationId);

	return { organizationId, role };
}
