import type { OrganizationRole } from "@superset/shared/auth";
import { COMPANY_SSO_PROVIDER_ID } from "@superset/shared/constants";
import { open, seal } from "@superset/shared/secret-box";
import { normalizeSsoIssuer } from "@superset/shared/sso-issuer";
import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth";
import { env } from "../../env";
import { recordSsoLogin } from "./membership";
import { isOrganizationRole } from "./roles";

export const SSO_SCOPES = ["openid", "profile", "email", "groups"];

export interface ResolvedSsoProvider {
	issuer: string;
	organizationId: string | null;
	roleMapping: Record<string, OrganizationRole>;
	defaultRole: OrganizationRole;
}

export interface SsoProviderCredentials extends ResolvedSsoProvider {
	clientId: string;
	clientSecret: string;
}

interface SsoProviderRow {
	id: string;
	issuer: string;
	clientId: string;
	encryptedClientSecret: string;
	organizationId: string;
	roleMapping: Record<string, OrganizationRole> | null;
	defaultRole: string;
}

export interface SsoProviderDeps {
	findByIssuer: (issuer: string) => Promise<SsoProviderRow | undefined>;
	envConfig: () => SsoProviderCredentials | null;
}

export function ssoProviderSecretAad(input: {
	id: string;
	issuer: string;
	organizationId: string;
}): string {
	return `organization-sso-provider:${input.id}:${input.issuer}:${input.organizationId}`;
}

export function encryptSsoClientSecret(
	secret: string,
	aad: Parameters<typeof ssoProviderSecretAad>[0],
): string {
	return seal(secret, ssoProviderSecretAad(aad));
}

export function buildSsoOAuthConfig(
	credentials: Pick<
		SsoProviderCredentials,
		"issuer" | "clientId" | "clientSecret"
	>,
): GenericOAuthConfig {
	return {
		providerId: COMPANY_SSO_PROVIDER_ID,
		discoveryUrl: `${credentials.issuer}/.well-known/openid-configuration`,
		issuer: credentials.issuer,
		clientId: credentials.clientId,
		clientSecret: credentials.clientSecret,
		pkce: true,
		scopes: [...SSO_SCOPES],
		mapProfileToUser: (profile) => {
			if (typeof profile.email === "string") {
				recordSsoLogin({
					email: profile.email,
					issuer: credentials.issuer,
					profile,
				});
			}
			return {};
		},
	};
}

export const ssoOAuthConfigs: GenericOAuthConfig[] = [];

export function ensureSsoOAuthConfig(
	credentials: Pick<
		SsoProviderCredentials,
		"issuer" | "clientId" | "clientSecret"
	>,
): void {
	const next = buildSsoOAuthConfig(credentials);
	const index = ssoOAuthConfigs.findIndex(
		(config) => config.providerId === COMPANY_SSO_PROVIDER_ID,
	);
	if (index >= 0) {
		ssoOAuthConfigs[index] = next;
	} else {
		ssoOAuthConfigs.push(next);
	}
}

export function getEnvSsoCredentials(): SsoProviderCredentials | null {
	const issuer = env.CLOSO_SSO_ISSUER
		? normalizeSsoIssuer(env.CLOSO_SSO_ISSUER)
		: null;
	if (!issuer || !env.CLOSO_SSO_CLIENT_ID || !env.CLOSO_SSO_CLIENT_SECRET) {
		return null;
	}
	return {
		issuer,
		clientId: env.CLOSO_SSO_CLIENT_ID,
		clientSecret: env.CLOSO_SSO_CLIENT_SECRET,
		organizationId: env.CLOSO_SSO_ORGANIZATION_ID ?? null,
		roleMapping: {},
		defaultRole: "member",
	};
}

const defaultDeps: SsoProviderDeps = {
	findByIssuer: async (issuer) => {
		const [{ db }, { organizationSsoProviders }, { eq }] = await Promise.all([
			import("@superset/db/client"),
			import("@superset/db/schema"),
			import("drizzle-orm"),
		]);
		return db.query.organizationSsoProviders.findFirst({
			where: eq(organizationSsoProviders.issuer, issuer),
			columns: {
				id: true,
				issuer: true,
				clientId: true,
				encryptedClientSecret: true,
				organizationId: true,
				roleMapping: true,
				defaultRole: true,
			},
		});
	},
	envConfig: getEnvSsoCredentials,
};

function toPublicProvider(
	provider: SsoProviderCredentials,
): ResolvedSsoProvider {
	return {
		issuer: provider.issuer,
		organizationId: provider.organizationId,
		roleMapping: provider.roleMapping,
		defaultRole: provider.defaultRole,
	};
}

export async function resolveSsoCredentialsByIssuer(
	rawIssuer: string,
	deps: SsoProviderDeps = defaultDeps,
): Promise<SsoProviderCredentials | null> {
	const issuer = normalizeSsoIssuer(rawIssuer);
	if (!issuer) return null;

	const row = await deps.findByIssuer(issuer);
	if (row) {
		const provider: SsoProviderCredentials = {
			issuer: row.issuer,
			clientId: row.clientId,
			clientSecret: open(
				row.encryptedClientSecret,
				ssoProviderSecretAad({
					id: row.id,
					issuer: row.issuer,
					organizationId: row.organizationId,
				}),
			),
			organizationId: row.organizationId,
			roleMapping: row.roleMapping ?? {},
			defaultRole: isOrganizationRole(row.defaultRole)
				? row.defaultRole
				: "member",
		};
		ensureSsoOAuthConfig(provider);
		return provider;
	}

	const fromEnv = deps.envConfig();
	if (fromEnv?.issuer === issuer) {
		ensureSsoOAuthConfig(fromEnv);
		return fromEnv;
	}
	return null;
}

export async function resolveSsoProviderByIssuer(
	rawIssuer: string,
	deps: SsoProviderDeps = defaultDeps,
): Promise<ResolvedSsoProvider | null> {
	const provider = await resolveSsoCredentialsByIssuer(rawIssuer, deps);
	return provider ? toPublicProvider(provider) : null;
}

const envSeed = getEnvSsoCredentials();
if (envSeed) {
	ensureSsoOAuthConfig(envSeed);
}
