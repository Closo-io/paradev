import { describe, expect, test } from "bun:test";
import {
	isValidOrganizationSlug,
	slugifyOrganizationName,
} from "./organization-slug";

describe("slugifyOrganizationName", () => {
	test("derives a valid slug from mixed-case names and accents", () => {
		expect(slugifyOrganizationName("Northwind Labs")).toBe("northwind-labs");
		expect(slugifyOrganizationName("  Café  Déjà Vu! ")).toBe("cafe-deja-vu");
	});

	test("collapses non-Latin names to an empty slug for manual entry", () => {
		expect(slugifyOrganizationName("Клозо")).toBe("");
		expect(isValidOrganizationSlug("ab")).toBe(false);
		expect(isValidOrganizationSlug("-bad-")).toBe(false);
		expect(isValidOrganizationSlug("good-slug-1")).toBe(true);
	});
});
