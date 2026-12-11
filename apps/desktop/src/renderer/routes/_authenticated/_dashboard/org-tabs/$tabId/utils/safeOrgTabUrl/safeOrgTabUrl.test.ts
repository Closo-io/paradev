import { describe, expect, test } from "bun:test";
import { safeOrgTabUrl } from "./safeOrgTabUrl";

describe("safeOrgTabUrl", () => {
	test("allows http and https URLs", () => {
		expect(safeOrgTabUrl("https://app.closo.io/atlas")).toBe(
			"https://app.closo.io/atlas",
		);
		expect(safeOrgTabUrl("http://localhost:3000")).toBe(
			"http://localhost:3000/",
		);
	});

	test("rejects javascript:, file:, and malformed URLs", () => {
		expect(safeOrgTabUrl("javascript:alert(1)")).toBeNull();
		expect(safeOrgTabUrl("file:///etc/passwd")).toBeNull();
		expect(safeOrgTabUrl("not a url")).toBeNull();
		expect(safeOrgTabUrl(undefined)).toBeNull();
	});
});
