export const CREDENTIAL_HARNESSES = [
	"kimi",
	"codex",
	"opencode",
	"gemini",
	"agy",
] as const;

export type CredentialHarness = (typeof CREDENTIAL_HARNESSES)[number];

export const CREDENTIAL_PROFILE_KINDS = [
	"api_key",
	"oauth_account",
	"custom_endpoint",
] as const;
export type CredentialProfileKindValue =
	(typeof CREDENTIAL_PROFILE_KINDS)[number];

export const CREDENTIAL_PROFILE_SCOPES = ["personal", "shared"] as const;
export type CredentialProfileScopeValue =
	(typeof CREDENTIAL_PROFILE_SCOPES)[number];

export type CredentialResolutionSource =
	| "session"
	| "project"
	| "organization"
	| "personal_default"
	| "local";

export interface CredentialProfileCandidate {
	id: string;
	harness: string;
	ownerUserId?: string;
	scope: CredentialProfileScopeValue;
	organizationIds: readonly string[];
}

export function selectCredentialProfileForLaunch(input: {
	harness: string;
	organizationId: string;
	userId: string;
	ownerUserId?: string;
	sessionProfileId?: string | null;
	projectProfileId?: string | null;
	orgBindingProfileId?: string | null;
	profiles: readonly CredentialProfileCandidate[];
	personalDefaultProfileId?: string | null;
}): { profileId: string | null; source: CredentialResolutionSource } {
	const byId = new Map(input.profiles.map((profile) => [profile.id, profile]));
	const allowed = (id: string | null | undefined, personalOnly = false) => {
		if (!id) return false;
		const profile = byId.get(id);
		if (!profile || profile.harness !== input.harness) return false;
		if (profile.ownerUserId && profile.ownerUserId !== input.userId)
			return false;
		if (personalOnly) return profile.scope === "personal";
		return (
			profile.scope === "personal" ||
			profile.organizationIds.includes(input.organizationId)
		);
	};

	if (allowed(input.sessionProfileId)) {
		return { profileId: input.sessionProfileId as string, source: "session" };
	}
	if (allowed(input.projectProfileId)) {
		return { profileId: input.projectProfileId as string, source: "project" };
	}
	if (allowed(input.orgBindingProfileId)) {
		return {
			profileId: input.orgBindingProfileId as string,
			source: "organization",
		};
	}
	if (allowed(input.personalDefaultProfileId, true)) {
		return {
			profileId: input.personalDefaultProfileId as string,
			source: "personal_default",
		};
	}
	return { profileId: null, source: "local" };
}

export function maskCredentialSecret(secret: string): string {
	const trimmed = secret.trim();
	if (trimmed.length <= 8) return "••••••••";
	const prefix = trimmed.slice(0, Math.min(3, trimmed.indexOf("-") + 1 || 3));
	return `${prefix}...${trimmed.slice(-4)}`;
}

export function credentialProfileToEnv(profile: {
	harness: string;
	kind: CredentialProfileKindValue;
	secret?: string | null;
	baseUrl?: string | null;
	defaultModel?: string | null;
}): Record<string, string> {
	const env: Record<string, string> = {};
	const key = profile.secret?.trim();
	const baseUrl = profile.baseUrl?.trim();
	const model = profile.defaultModel?.trim();

	switch (profile.harness) {
		case "kimi":
			if (key) env.KIMI_API_KEY = key;
			if (baseUrl) env.KIMI_BASE_URL = baseUrl;
			if (model) env.KIMI_MODEL = model;
			break;
		case "codex":
		case "opencode":
			if (key) env.OPENAI_API_KEY = key;
			if (baseUrl) env.OPENAI_BASE_URL = baseUrl;
			break;
		case "gemini":
		case "agy":
			if (key) env.GEMINI_API_KEY = key;
			if (baseUrl) env.GEMINI_BASE_URL = baseUrl;
			if (model) env.GEMINI_MODEL = model;
			break;
		default:
			break;
	}
	return env;
}
