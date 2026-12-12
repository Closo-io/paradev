import { describe, expect, test } from "bun:test";
import { assertArtifactHostMatch, pageUrl } from "./page-url";

describe("artifact page URLs and host isolation", () => {
	test("uses the organization domain when set and falls back to the web URL", () => {
		expect(pageUrl("protocol-knit-abc", "artifacts.closo.io")).toBe(
			"https://artifacts.closo.io/protocol-knit-abc",
		);
		expect(pageUrl("protocol-knit-abc", null)).toMatch(
			/\/page\/protocol-knit-abc$/,
		);
	});

	test("rejects a page from another organization on a custom artifact host", () => {
		expect(assertArtifactHostMatch("org-a", "org-a")).toBe(true);
		expect(assertArtifactHostMatch("org-b", "org-a")).toBe(false);
		expect(assertArtifactHostMatch("org-b", null)).toBe(true);
	});
});
