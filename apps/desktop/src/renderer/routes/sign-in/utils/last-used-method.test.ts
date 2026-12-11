import { describe, expect, test } from "bun:test";
import {
	lastUsedSsoIssuer,
	normalizeSsoIssuerInput,
	readLastUsedMethod,
	serializeLastUsedMethod,
} from "./last-used-method";

describe("last-used-method", () => {
	test("keeps existing github, google and dev values working", () => {
		expect(readLastUsedMethod("github")).toBe("github");
		expect(readLastUsedMethod("google")).toBe("google");
		expect(readLastUsedMethod("dev")).toBe("dev");
		expect(readLastUsedMethod(null)).toBeNull();
		expect(readLastUsedMethod("unknown")).toBeNull();
	});

	test("round-trips an SSO issuer with trailing-slash normalization", () => {
		const method = {
			provider: "company-sso" as const,
			issuer: "https://auth.closo.io",
		};
		const stored = serializeLastUsedMethod(method);
		expect(stored).toBe("sso:https://auth.closo.io");
		const parsed = readLastUsedMethod(`${stored}/`);
		expect(parsed).toEqual(method);
		expect(lastUsedSsoIssuer(parsed)).toBe("https://auth.closo.io");
		expect(lastUsedSsoIssuer("github")).toBeNull();
	});

	test("validates issuer input from the dialog", () => {
		expect(normalizeSsoIssuerInput("https://auth.closo.io///")).toBe(
			"https://auth.closo.io",
		);
		expect(normalizeSsoIssuerInput("http://auth.closo.io")).toBeNull();
		expect(normalizeSsoIssuerInput("garbage")).toBeNull();
	});
});
