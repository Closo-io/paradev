import { describe, expect, test } from "bun:test";
import {
	normalizeSsoIssuer,
	parseSsoLastUsedMethod,
	ssoLastUsedMethod,
} from "./sso-issuer";

describe("normalizeSsoIssuer", () => {
	test("strips trailing slashes and surrounding whitespace", () => {
		expect(normalizeSsoIssuer("  https://auth.closo.io///  ")).toBe(
			"https://auth.closo.io",
		);
		expect(normalizeSsoIssuer("https://sso.example.com/oidc/")).toBe(
			"https://sso.example.com/oidc",
		);
	});

	test("requires https except for local loopback development", () => {
		expect(normalizeSsoIssuer("http://auth.closo.io")).toBeNull();
		expect(normalizeSsoIssuer("ftp://auth.closo.io")).toBeNull();
		expect(normalizeSsoIssuer("not-a-url")).toBeNull();
		expect(normalizeSsoIssuer("")).toBeNull();
		expect(normalizeSsoIssuer("http://localhost:9000/")).toBe(
			"http://localhost:9000",
		);
	});

	test("rejects credentials, query strings and fragments", () => {
		expect(normalizeSsoIssuer("https://user:pw@auth.closo.io")).toBeNull();
		expect(normalizeSsoIssuer("https://auth.closo.io?x=1")).toBeNull();
		expect(normalizeSsoIssuer("https://auth.closo.io#frag")).toBeNull();
	});
});

describe("sso last-used-method serialization", () => {
	test("round-trips a normalized issuer", () => {
		const key = ssoLastUsedMethod("https://auth.closo.io");
		expect(key).toBe("sso:https://auth.closo.io");
		expect(parseSsoLastUsedMethod(`${key}/`)).toEqual({
			issuer: "https://auth.closo.io",
		});
	});

	test("ignores malformed stored values", () => {
		expect(parseSsoLastUsedMethod("sso:not-a-url")).toBeNull();
		expect(parseSsoLastUsedMethod("github")).toBeNull();
		expect(parseSsoLastUsedMethod(null)).toBeNull();
	});
});
