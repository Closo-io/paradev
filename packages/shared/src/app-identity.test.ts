import { describe, expect, test } from "bun:test";

const ROOT_DOMAIN_VARS = [
	"NEXT_PUBLIC_ROOT_DOMAIN",
	"EXPO_PUBLIC_ROOT_DOMAIN",
	"NEXT_PUBLIC_MARKETING_URL",
	"NEXT_PUBLIC_DOCS_URL",
	"NEXT_PUBLIC_API_URL",
	"PARADEV_API_URL",
	"NEXT_PUBLIC_WEB_URL",
	"PARADEV_WEB_URL",
	"NEXT_PUBLIC_DESKTOP_RELEASES_URL",
	"PARADEV_DESKTOP_RELEASES_URL",
];

function loadConstants(overrides: Record<string, string> = {}) {
	const env: Record<string, string | undefined> = { ...process.env };
	for (const key of ROOT_DOMAIN_VARS) delete env[key];
	const script = `
		const { CANONICAL_URLS, COMPANY, DESKTOP_RELEASES_URL, DESKTOP_DOWNLOAD_LINKS } = await import("./constants.ts");
		console.log(JSON.stringify({ CANONICAL_URLS, COMPANY, DESKTOP_RELEASES_URL, DESKTOP_DOWNLOAD_LINKS }));
	`;
	const result = Bun.spawnSync(["bun", "-e", script], {
		cwd: import.meta.dir,
		env: { ...env, ...overrides },
	});
	if (result.exitCode !== 0) throw new Error(result.stderr.toString());
	return JSON.parse(result.stdout.toString());
}

describe("root-domain constants", () => {
	test("equal the production literals when no env var is set", () => {
		const { CANONICAL_URLS, COMPANY } = loadConstants();
		expect(CANONICAL_URLS).toEqual({
			MARKETING: "https://superset.sh",
			API: "https://paradev-api.closo.io",
			APP: "https://paradev.closo.io",
			DOCS: "https://docs.superset.sh",
			MCP: "https://api.paradev.com/mcp",
		});
		expect(COMPANY).toMatchObject({
			NAME: "Paradev",
			DOMAIN: "superset.sh",
			EMAIL_DOMAIN: "@superset.sh",
			MARKETING_URL: "https://superset.sh",
			DOCS_URL: "https://docs.superset.sh",
			TERMS_URL: "https://superset.sh/terms",
			PRIVACY_URL: "https://superset.sh/privacy",
			SUPPORT_EMAIL: "support@superset.sh",
			MAIL_TO: "mailto:support@superset.sh",
			TEAM_EMAIL: "team@superset.sh",
			STATUS_URL: "https://status.superset.sh",
			TRUST_URL: "https://trust.superset.sh",
		});
	});

	test("an empty env var keeps the default", () => {
		const { CANONICAL_URLS } = loadConstants({
			NEXT_PUBLIC_ROOT_DOMAIN: "",
			EXPO_PUBLIC_ROOT_DOMAIN: "",
			NEXT_PUBLIC_API_URL: "",
			PARADEV_WEB_URL: "",
		});
		expect(CANONICAL_URLS.API).toBe("https://paradev-api.closo.io");
		expect(CANONICAL_URLS.APP).toBe("https://paradev.closo.io");
	});

	test("honours API and web URL overrides", () => {
		const { CANONICAL_URLS } = loadConstants({
			PARADEV_API_URL: "https://api.example.org",
			PARADEV_WEB_URL: "https://app.example.org",
		});
		expect(CANONICAL_URLS.API).toBe("https://api.example.org");
		expect(CANONICAL_URLS.APP).toBe("https://app.example.org");
	});

	test("follow NEXT_PUBLIC_ROOT_DOMAIN, or EXPO_PUBLIC_ROOT_DOMAIN on mobile", () => {
		for (const key of ["NEXT_PUBLIC_ROOT_DOMAIN", "EXPO_PUBLIC_ROOT_DOMAIN"]) {
			const { CANONICAL_URLS, COMPANY } = loadConstants({
				[key]: "example.org",
			});
			expect(CANONICAL_URLS.API).toBe("https://paradev-api.closo.io");
			expect(CANONICAL_URLS.APP).toBe("https://paradev.closo.io");
			expect(CANONICAL_URLS.MARKETING).toBe("https://example.org");
			expect(COMPANY.MAIL_TO).toBe("mailto:support@example.org");
		}
	});

	test("defaults desktop downloads to Closo releases and honours overrides", () => {
		const fallback = loadConstants();
		expect(fallback.DESKTOP_RELEASES_URL).toBe(
			"https://github.com/Closo-io/paradev/releases/latest",
		);
		expect(fallback.DESKTOP_DOWNLOAD_LINKS.macArm64).toBe(
			"https://github.com/Closo-io/paradev/releases/latest/download/Paradev-arm64.dmg",
		);
		const custom = loadConstants({
			PARADEV_DESKTOP_RELEASES_URL: "https://releases.example.org/latest/",
		});
		expect(custom.DESKTOP_RELEASES_URL).toBe(
			"https://releases.example.org/latest",
		);
		expect(custom.DESKTOP_DOWNLOAD_LINKS.windowsX64).toBe(
			"https://releases.example.org/latest/download/Paradev-x64.exe",
		);
	});

	test("canonical URLs ignore per-deployment URL overrides", () => {
		const { CANONICAL_URLS, COMPANY } = loadConstants({
			NEXT_PUBLIC_MARKETING_URL: "http://localhost:3002",
			NEXT_PUBLIC_DOCS_URL: "http://localhost:3004",
		});
		expect(COMPANY.MARKETING_URL).toBe("http://localhost:3002");
		expect(CANONICAL_URLS.MARKETING).toBe("https://superset.sh");
		expect(CANONICAL_URLS.DOCS).toBe("https://docs.superset.sh");
	});
});
