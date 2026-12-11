import {
	type AuthProvider,
	COMPANY_SSO_PROVIDER_ID,
} from "@superset/shared/constants";
import {
	normalizeSsoIssuer,
	parseSsoLastUsedMethod,
	ssoLastUsedMethod,
} from "@superset/shared/sso-issuer";

export const LAST_USED_METHOD_KEY = "superset-last-auth-method";

export type SocialAuthProvider = Exclude<
	AuthProvider,
	typeof COMPANY_SSO_PROVIDER_ID
>;

export type AuthMethod =
	| SocialAuthProvider
	| "dev"
	| { provider: typeof COMPANY_SSO_PROVIDER_ID; issuer: string };

export function readLastUsedMethod(raw: string | null): AuthMethod | null {
	if (raw === "github" || raw === "google" || raw === "dev") return raw;
	const sso = parseSsoLastUsedMethod(raw);
	return sso ? { provider: COMPANY_SSO_PROVIDER_ID, issuer: sso.issuer } : null;
}

export function serializeLastUsedMethod(method: AuthMethod): string {
	if (typeof method === "string") return method;
	return ssoLastUsedMethod(method.issuer);
}

export function lastUsedSsoIssuer(method: AuthMethod | null): string | null {
	return method && typeof method === "object" ? method.issuer : null;
}

export function normalizeSsoIssuerInput(raw: string): string | null {
	return normalizeSsoIssuer(raw);
}
