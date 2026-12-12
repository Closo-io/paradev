import { describe, expect, test } from "bun:test";
import { customPageHost } from "./pageCardHost";

describe("customPageHost", () => {
	test("returns the custom artifact host and hides the default web host", () => {
		expect(
			customPageHost(
				"https://artifacts.closo.io/protocol-knit-a1b2",
				"https://app.paradev.com",
			),
		).toBe("artifacts.closo.io");
		expect(
			customPageHost(
				"https://app.paradev.com/page/abc",
				"https://app.paradev.com",
			),
		).toBeNull();
		expect(customPageHost("not-a-url", undefined)).toBeNull();
	});
});
