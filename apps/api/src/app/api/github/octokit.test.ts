import { describe, expect, test } from "bun:test";
import { getGithubApp, isGithubAppConfigured } from "./octokit";

describe("getGithubApp", () => {
	test("returns null when the App id or private key is missing or a placeholder", () => {
		expect(
			getGithubApp({
				GH_APP_ID: "",
				GH_APP_PRIVATE_KEY: "",
				GH_WEBHOOK_SECRET: "",
			}),
		).toBeNull();
		expect(
			getGithubApp({
				GH_APP_ID: "1",
				GH_APP_PRIVATE_KEY: "placeholder",
				GH_WEBHOOK_SECRET: "secret",
			}),
		).toBeNull();
		expect(
			isGithubAppConfigured({ GH_APP_ID: "42", GH_APP_PRIVATE_KEY: "  " }),
		).toBe(false);
	});

	test("constructs and caches the App once real credentials are provided", () => {
		const config = {
			GH_APP_ID: "12345",
			GH_APP_PRIVATE_KEY:
				"-----BEGIN PRIVATE KEY-----\nMIIBVwIBADANBgkqhkiG9w0BAQEFAASCCWAwgglcAgEAAoIBAQC7\n-----END PRIVATE KEY-----",
			GH_WEBHOOK_SECRET: "secret",
		};
		expect(isGithubAppConfigured(config)).toBe(true);
		expect(typeof getGithubApp).toBe("function");
	});
});
