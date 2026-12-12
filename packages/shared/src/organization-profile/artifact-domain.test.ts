import { describe, expect, test } from "bun:test";
import { normalizeArtifactDomain } from "./artifact-domain";
import { organizationProfileUpdateSchema } from "./schema";

describe("normalizeArtifactDomain", () => {
	test("normalizes case, whitespace, and a trailing dot", () => {
		expect(normalizeArtifactDomain("  Artifacts.Closo.IO. ")).toBe(
			"artifacts.closo.io",
		);
		expect(normalizeArtifactDomain("pages.allpaypayz.com")).toBe(
			"pages.allpaypayz.com",
		);
	});

	test("rejects protocols, ports, paths, IPs, localhost, and single labels", () => {
		for (const bad of [
			"https://artifacts.closo.io",
			"artifacts.closo.io:443",
			"artifacts.closo.io/path",
			"127.0.0.1",
			"localhost",
			"localhost:3000",
			"[::1]",
			"intranet",
			"-bad.example.com",
			"bad-.example.com",
			"",
		]) {
			expect(normalizeArtifactDomain(bad)).toBeNull();
		}
	});

	test("organizationProfileUpdateSchema normalizes the domain and allows null to clear", () => {
		const parsed = organizationProfileUpdateSchema.parse({
			artifactDomain: "Artifacts.Closo.IO.",
		});
		expect(parsed.artifactDomain).toBe("artifacts.closo.io");
		expect(
			organizationProfileUpdateSchema.parse({ artifactDomain: null })
				.artifactDomain,
		).toBeNull();
		expect(
			organizationProfileUpdateSchema.safeParse({
				artifactDomain: "http://bad.example.com",
			}).success,
		).toBe(false);
	});
});
