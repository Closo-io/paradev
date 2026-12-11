import { describe, expect, test } from "bun:test";
import { buildDesktopConnectUrl } from "./connect-url";

describe("buildDesktopConnectUrl", () => {
	test("builds the existing GitHub and Google connect URL unchanged", () => {
		const url = new URL(
			buildDesktopConnectUrl({
				apiUrl: "https://api.paradev.com",
				protocol: "paradev",
				provider: "github",
				state: "abc",
				isLinux: true,
				localCallbackUrl: "http://127.0.0.1:48018/auth/callback",
			}),
		);
		expect(url.pathname).toBe("/api/auth/desktop/connect");
		expect(url.searchParams.get("provider")).toBe("github");
		expect(url.searchParams.get("issuer")).toBeNull();
		expect(url.searchParams.get("state")).toBe("abc");
		expect(url.searchParams.get("local_callback")).toBe(
			"http://127.0.0.1:48018/auth/callback",
		);
	});

	test("includes the normalized issuer for company-sso", () => {
		const url = new URL(
			buildDesktopConnectUrl({
				apiUrl: "https://api.paradev.com",
				protocol: "paradev",
				provider: "company-sso",
				issuer: "https://auth.closo.io///",
				state: "xyz",
				isLinux: false,
			}),
		);
		expect(url.searchParams.get("provider")).toBe("company-sso");
		expect(url.searchParams.get("issuer")).toBe("https://auth.closo.io");
		expect(url.searchParams.get("local_callback")).toBeNull();
	});

	test("rejects an invalid SSO issuer before opening the browser", () => {
		expect(() =>
			buildDesktopConnectUrl({
				apiUrl: "https://api.paradev.com",
				protocol: "paradev",
				provider: "company-sso",
				issuer: "http://auth.closo.io",
				state: "xyz",
				isLinux: false,
			}),
		).toThrow("Invalid SSO issuer URL");
	});
});
