import { describe, expect, test } from "bun:test";
import { inferProjectAppearance } from "./project-appearance";

describe("inferProjectAppearance", () => {
	test("uses company brand colors for Closo, Appz, Integra and Personal", () => {
		expect(inferProjectAppearance("Closo").color).toBe("#5865f2");
		expect(inferProjectAppearance("Appz").color).toBe("#ff3d00");
		expect(inferProjectAppearance("AI Integra").color).toBe("#11877e");
		expect(inferProjectAppearance("Personal").color).toBe("#6b7280");
	});

	test("picks meaningful Phosphor icons from names and repositories", () => {
		expect(inferProjectAppearance("Closo Frontend").icon).toBe("globe-simple");
		expect(inferProjectAppearance("Closo Backend").icon).toBe("hard-drives");
		expect(inferProjectAppearance("Дизайн-система").icon).toBe("paint-brush");
		expect(inferProjectAppearance("closo: Серверы и релизы").icon).toBe(
			"shield-check",
		);
		expect(inferProjectAppearance("closo: Тесты и качество").icon).toBe(
			"test-tube",
		);
		expect(inferProjectAppearance("Платежи", ["/work/legal-works"]).icon).toBe(
			"credit-card",
		);
		expect(inferProjectAppearance("Mystery").icon).toBe("folder-simple");
	});
});
