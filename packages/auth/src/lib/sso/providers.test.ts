import { afterEach, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { seal } from "@superset/shared/secret-box";
import {
	buildSsoOAuthConfig,
	resolveSsoCredentialsByIssuer,
	resolveSsoProviderByIssuer,
	ssoOAuthConfigs,
	ssoProviderSecretAad,
} from "./providers";

const originalKey = process.env.SECRETS_ENCRYPTION_KEY;
const testKey = randomBytes(32).toString("base64");
process.env.SECRETS_ENCRYPTION_KEY = testKey;

afterEach(() => {
	if (originalKey === undefined) delete process.env.SECRETS_ENCRYPTION_KEY;
	else process.env.SECRETS_ENCRYPTION_KEY = originalKey;
});

describe("resolveSsoProviderByIssuer", () => {
	test("resolves a DB provider by normalized issuer and decrypts its secret", async () => {
		const aadInput = {
			id: "11111111-1111-4111-8111-111111111111",
			issuer: "https://auth.closo.io",
			organizationId: "22222222-2222-4222-8222-222222222222",
		};
		const findByIssuer = mock(async (issuer: string) =>
			issuer === "https://auth.closo.io"
				? {
						...aadInput,
						clientId: "paradev-desktop",
						encryptedClientSecret: seal(
							"super-secret",
							ssoProviderSecretAad(aadInput),
						),
						roleMapping: { admins: "admin" as const },
						defaultRole: "member",
					}
				: undefined,
		);

		const publicProvider = await resolveSsoProviderByIssuer(
			"https://auth.closo.io/",
			{ findByIssuer, envConfig: () => null },
		);
		expect(publicProvider).toEqual({
			issuer: "https://auth.closo.io",
			organizationId: aadInput.organizationId,
			roleMapping: { admins: "admin" },
			defaultRole: "member",
		});
		expect(JSON.stringify(publicProvider)).not.toContain("super-secret");

		const credentials = await resolveSsoCredentialsByIssuer(
			"https://auth.closo.io/",
			{ findByIssuer, envConfig: () => null },
		);
		expect(credentials?.clientSecret).toBe("super-secret");
		const registered = ssoOAuthConfigs.find(
			(config) => config.providerId === "company-sso",
		);
		expect(registered?.discoveryUrl).toBe(
			"https://auth.closo.io/.well-known/openid-configuration",
		);
		expect(registered?.pkce).toBe(true);
		expect(registered?.scopes).toEqual([
			"openid",
			"profile",
			"email",
			"groups",
		]);
	});

	test("falls back to the ENV seed when the DB has no row", async () => {
		const provider = await resolveSsoCredentialsByIssuer(
			"https://auth.closo.io/",
			{
				findByIssuer: async () => undefined,
				envConfig: () => ({
					issuer: "https://auth.closo.io",
					clientId: "env-client",
					clientSecret: "env-secret",
					organizationId: null,
					roleMapping: {},
					defaultRole: "member",
				}),
			},
		);
		expect(provider?.clientId).toBe("env-client");
		expect(provider?.clientSecret).toBe("env-secret");
	});

	test("returns null for an unconfigured or invalid issuer", async () => {
		const deps = { findByIssuer: async () => undefined, envConfig: () => null };
		expect(
			await resolveSsoProviderByIssuer("https://other.example", deps),
		).toBeNull();
		expect(
			await resolveSsoProviderByIssuer("http://auth.closo.io", deps),
		).toBeNull();
	});
});

describe("buildSsoOAuthConfig", () => {
	test("records SSO claims for membership sync during profile mapping", async () => {
		const { peekSsoLogin, clearSsoLogin } = await import("./membership");
		const config = buildSsoOAuthConfig({
			issuer: "https://auth.closo.io",
			clientId: "paradev-desktop",
			clientSecret: "secret",
		});
		await config.mapProfileToUser?.({
			sub: "user-1",
			email: "Dev@Closo.io",
			groups: ["admins"],
		});
		expect(peekSsoLogin("dev@closo.io")).toMatchObject({
			issuer: "https://auth.closo.io",
			groups: ["admins"],
		});
		clearSsoLogin("dev@closo.io");
	});
});
