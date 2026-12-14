import { expect, test } from "bun:test";
import {
	atlasArticle,
	atlasComplete,
	isClosoTracker,
	isFeatureTask,
	linkedArticle,
	recordAtlasArticle,
	requiresAtlas,
	withAtlasChecklist,
} from "./atlas";

test("old tasks are unaffected and explicit feature tasks are identified", () => {
	expect(isFeatureTask("Task", "feat(chat): export")).toBe(true);
	expect(isFeatureTask("Новая функция")).toBe(true);
	expect(isFeatureTask("Bug", "bug with feature flags")).toBe(false);
	expect(isClosoTracker("https://op.closo.io/work_packages/43")).toBe(true);
	expect(isClosoTracker("https://op.closo.io.example.net")).toBe(false);
});
test("checklist is idempotent and needs both checkmarks and a specific page", () => {
	const d = withAtlasChecklist("Original");
	expect(withAtlasChecklist(d)).toBe(d);
	expect(requiresAtlas(d)).toBe(true);
	expect(atlasComplete(d + "\nhttps://atlas.closo.io/#p-chat")).toBe(false);
	expect(atlasComplete(d.replaceAll("[ ]", "[x]"))).toBe(false);
	const complete = recordAtlasArticle(d, "https://atlas.closo.io/#p-chat");
	expect(complete).toContain("Original");
	expect(atlasComplete(complete ?? "")).toBe(true);
	expect(
		recordAtlasArticle(complete ?? "", "https://atlas.closo.io/#p-chat"),
	).toBe(complete);
});
test("rejects external, empty and ambiguous references", () => {
	for (const v of [
		"http://atlas.closo.io/#abc",
		"https://atlas.closo.io/",
		"https://atlas.closo.io.evil/#abc",
		"https://atlas.closo.io/u#x",
		"https://user@atlas.closo.io/#abc",
		"https://atlas.closo.io/?t=1#abc",
		"https://atlas.closo.io/#bad link",
	])
		expect(atlasArticle(v)).toBeNull();
});

test("updating the proof preserves comments and selects the confirmed article", () => {
	const d =
		withAtlasChecklist("Context https://atlas.closo.io/#old") + " — comment";
	const first = recordAtlasArticle(d, "https://atlas.closo.io/#first") ?? "";
	const updated =
		recordAtlasArticle(
			first + " (verified)",
			"https://atlas.closo.io/#second",
		) ?? "";
	expect(updated).toContain(" — comment");
	expect(updated).toContain("#second (verified)");
	expect(updated).not.toContain("#first");
	expect(linkedArticle(updated)).toBe("https://atlas.closo.io/#second");
	expect(atlasComplete(updated)).toBe(true);
});
