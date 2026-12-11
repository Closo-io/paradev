import { expect, mock, test } from "bun:test";
import { desktopConnect } from "./desktopConnect";

const base = "https://api.superset.sh/api/auth/desktop/connect";
const options = () => ({
	webUrl: "https://app.superset.sh",
	enabled: "true",
	lookup: mock(async () => true),
	signInSocial: mock(async (_input: unknown) =>
		Response.json(
			{ url: "https://accounts.example/oauth" },
			{ headers: { "set-cookie": "old-state=issued; Secure" } },
		),
	),
	resolveSsoProvider: mock(async (_issuer: string) => null),
	signInOAuth2: mock(async (_input: unknown) =>
		Response.json(
			{ url: "https://auth.closo.io/api/oidc/authorization?client_id=paradev" },
			{ headers: { "set-cookie": "sso-state=issued; Secure" } },
		),
	),
});

test("validation errors happen before routing or OAuth", async () => {
	for (const [query, error] of [
		["", "Missing provider or state"],
		["?provider=google", "Missing provider or state"],
		["?provider=other&state=x", "Invalid provider"],
		["?provider=github&state=x&protocol=https", "Invalid protocol"],
	]) {
		const dependencies = options();
		const response = await desktopConnect(
			new Request(base + query),
			dependencies,
		);
		expect(response.status).toBe(400);
		expect(await response.text()).toBe(error);
		expect(dependencies.lookup).not.toHaveBeenCalled();
		expect(dependencies.signInSocial).not.toHaveBeenCalled();
		expect(response.headers.get("set-cookie")).toBeNull();
	}
});

test("moves both providers and protocol variants before issuing old OAuth state, preserving raw query", async () => {
	for (const provider of ["google", "github"]) {
		for (const protocol of [
			"superset",
			"superset-dev",
			"superset-my-worktree2",
			"Superset",
		]) {
			const query = `?provider=${provider}&state=a%2Fb+c&state=duplicate&protocol=${protocol}&local_callback=http%3A%2F%2F127.0.0.1%3A3456%2Fauth%2Fcallback`;
			const dependencies = options();
			const response = await desktopConnect(
				new Request(base + query),
				dependencies,
			);
			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				`https://api.paradev.com/api/auth/desktop/connect${query}`,
			);
			expect(response.headers.get("cache-control")).toBe("private, no-store");
			expect(response.headers.get("set-cookie")).not.toContain("old-state");
			expect(dependencies.signInSocial).not.toHaveBeenCalled();
		}
	}
});

test("gate off retains existing OAuth response and loopback validation without lookup or rollout cookie", async () => {
	for (const callback of [
		"http://localhost:3456/auth/callback",
		"https://evil.test/auth/callback",
		"garbage",
	]) {
		const dependencies = { ...options(), enabled: "false" };
		const response = await desktopConnect(
			new Request(
				`${base}?provider=google&state=test&local_callback=${encodeURIComponent(callback)}`,
			),
			dependencies,
		);
		expect(response.headers.get("location")).toBe(
			"https://accounts.example/oauth",
		);
		expect(response.headers.getSetCookie()).toEqual([
			"old-state=issued; Secure",
		]);
		expect(dependencies.lookup).not.toHaveBeenCalled();
		const input = dependencies.signInSocial.mock.calls[0]?.[0] as {
			body: { callbackURL: string };
		};
		const target = new URL(input.body.callbackURL);
		expect(target.searchParams.get("desktop_state")).toBe("test");
		expect(target.searchParams.get("desktop_local_callback")).toBe(
			callback.startsWith("http://localhost") ? callback : null,
		);
	}
});

test("final, stage, preview and non-GET requests retain existing OAuth path", async () => {
	for (const origin of [
		"https://api.paradev.com",
		"https://api.stage.paradev.com",
		"https://api.pr-1.paradev.com",
	]) {
		const dependencies = options();
		await desktopConnect(
			new Request(
				`${origin}/api/auth/desktop/connect?provider=github&state=test`,
			),
			dependencies,
		);
		expect(dependencies.lookup).not.toHaveBeenCalled();
		expect(dependencies.signInSocial).toHaveBeenCalledTimes(1);
	}
	const dependencies = options();
	await desktopConnect(
		new Request(`${base}?provider=google&state=test`, { method: "HEAD" }),
		dependencies,
	);
	expect(dependencies.lookup).not.toHaveBeenCalled();
});

const finalBase = "https://api.paradev.com/api/auth/desktop/connect";

test("company-sso validates the issuer before starting OAuth", async () => {
	for (const query of [
		"?provider=company-sso&state=x",
		"?provider=company-sso&state=x&issuer=http%3A%2F%2Fauth.closo.io",
	]) {
		const dependencies = options();
		const response = await desktopConnect(
			new Request(finalBase + query),
			dependencies,
		);
		expect(response.status).toBe(400);
		expect(await response.text()).toBe("Invalid SSO issuer");
		expect(dependencies.resolveSsoProvider).not.toHaveBeenCalled();
		expect(dependencies.signInOAuth2).not.toHaveBeenCalled();
	}
});

test("company-sso returns a clear error when the issuer is not configured", async () => {
	const dependencies = options();
	const response = await desktopConnect(
		new Request(
			`${finalBase}?provider=company-sso&state=x&issuer=https%3A%2F%2Fauth.closo.io%2F`,
		),
		dependencies,
	);
	expect(response.status).toBe(400);
	expect(await response.text()).toContain("not configured");
	expect(dependencies.resolveSsoProvider).toHaveBeenCalledWith(
		"https://auth.closo.io/",
	);
	expect(dependencies.signInOAuth2).not.toHaveBeenCalled();
});

test("company-sso starts genericOAuth with PKCE provider id and desktop callback", async () => {
	const dependencies = {
		...options(),
		resolveSsoProvider: mock(async () => ({
			issuer: "https://auth.closo.io",
			organizationId: "org-1",
			roleMapping: {},
			defaultRole: "member" as const,
		})),
	};
	const response = await desktopConnect(
		new Request(
			`${finalBase}?provider=company-sso&state=abc&protocol=paradev&issuer=https%3A%2F%2Fauth.closo.io%2F`,
		),
		dependencies,
	);
	expect(response.status).toBe(307);
	expect(response.headers.get("location")).toBe(
		"https://auth.closo.io/api/oidc/authorization?client_id=paradev",
	);
	expect(response.headers.getSetCookie()).toEqual(["sso-state=issued; Secure"]);
	expect(dependencies.signInSocial).not.toHaveBeenCalled();
	const input = dependencies.signInOAuth2.mock.calls[0]?.[0] as {
		body: {
			providerId: string;
			callbackURL: string;
			additionalData: { ssoIssuer: string };
		};
	};
	expect(input.body.providerId).toBe("company-sso");
	expect(input.body.additionalData).toEqual({
		ssoIssuer: "https://auth.closo.io",
	});
	const callback = new URL(input.body.callbackURL);
	expect(callback.searchParams.get("desktop_state")).toBe("abc");
	expect(callback.searchParams.get("desktop_protocol")).toBe("paradev");
});
