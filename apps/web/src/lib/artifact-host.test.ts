import { describe, expect, test } from "bun:test";
import { artifactPageRewritePath, normalizeRequestHost } from "./artifact-host";

describe("artifact host routing", () => {
	test("normalizes the Host header and strips ports", () => {
		expect(normalizeRequestHost("Artifacts.Closo.IO:443")).toBe(
			"artifacts.closo.io",
		);
		expect(normalizeRequestHost(undefined)).toBeNull();
	});

	test("rewrites /<slug> to /page/<slug> and leaves app and static routes alone", () => {
		expect(artifactPageRewritePath("/closo-protocol-knit-x7k2")).toBe(
			"/page/closo-protocol-knit-x7k2",
		);
		for (const path of [
			"/",
			"/page/closo-protocol-knit-x7k2",
			"/api/trpc",
			"/trpc/page.pull",
			"/_next/static/chunk.js",
			"/auth/callback",
			"/sign-in",
			"/favicon.ico",
			"/Bad_Slug",
		]) {
			expect(artifactPageRewritePath(path)).toBeNull();
		}
	});
});
