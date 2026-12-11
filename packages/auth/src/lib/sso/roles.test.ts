import { describe, expect, test } from "bun:test";
import { extractSsoGroups, mapSsoGroupsToRole } from "./roles";

describe("extractSsoGroups", () => {
	test("reads string arrays and delimited strings", () => {
		expect(extractSsoGroups({ groups: ["devs", "admins"] })).toEqual([
			"devs",
			"admins",
		]);
		expect(extractSsoGroups({ groups: "devs admins,ops" })).toEqual([
			"devs",
			"admins",
			"ops",
		]);
	});

	test("returns an empty list for missing or non-string claims", () => {
		expect(extractSsoGroups({})).toEqual([]);
		expect(extractSsoGroups({ groups: [1, null, ""] })).toEqual([]);
	});
});

describe("mapSsoGroupsToRole", () => {
	const mapping = {
		admins: "admin",
		owners: "owner",
		staff: "member",
	} as const;

	test("picks the highest-privilege mapped role regardless of group order", () => {
		expect(mapSsoGroupsToRole(["staff", "admins"], mapping, "member")).toBe(
			"admin",
		);
		expect(mapSsoGroupsToRole(["admins", "owners"], mapping, "member")).toBe(
			"owner",
		);
	});

	test("falls back to defaultRole when no group matches", () => {
		expect(mapSsoGroupsToRole(["external"], mapping, "admin")).toBe("admin");
		expect(mapSsoGroupsToRole([], mapping, "member")).toBe("member");
	});

	test("ignores invalid roles in mapping or defaultRole", () => {
		expect(
			mapSsoGroupsToRole(["bad"], { bad: "superuser" as never }, "member"),
		).toBe("member");
		expect(mapSsoGroupsToRole([], {}, "superuser" as never)).toBe("member");
	});
});
