import { expect, test } from "bun:test";
import { chapters, guideRole } from "./chapters";

test("guides follow the session kind, independently of the session title", () => {
	expect(guideRole("company_lead")).toBe("coordinator");
	expect(guideRole("project_lead")).toBe("lead");
	expect(guideRole("dialog")).toBe("session");
	expect(guideRole()).toBe("session");
	for (const role of ["coordinator", "lead", "session"] as const) {
		const ru = chapters(role, true),
			en = chapters(role, false);
		expect(ru.map((c) => c.scene)).toEqual(en.map((c) => c.scene));
		expect(new Set(ru.map((c) => c.title)).size).toBe(ru.length);
		expect(ru.some((c) => c.scene === "handoff")).toBe(true);
		for (const page of [...ru, ...en]) {
			expect(page.prompt.length).toBeGreaterThan(35);
			expect(page.labels.length).toBe(3);
		}
	}
});
