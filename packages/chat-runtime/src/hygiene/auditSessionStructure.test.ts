import { describe, expect, test } from "bun:test";
import type { ChatSessionRow } from "../db";
import {
	auditSessionStructure,
	parseProjectMap,
} from "./auditSessionStructure";

const MAP = `
- **Инфра**: сервер выкладок, деплой, CI (repos: allpaypayz-api, deploy)
- **Temporal**: переход на Temporal, воркфлоу (repos: temporal-worker)
- **Google Ads**: метки, кампании (repos: google-ads)
`;

function row(
	sessionId: string,
	patch: Partial<ChatSessionRow> = {},
): ChatSessionRow {
	return {
		sessionId,
		scopeId: "ws-1",
		harness: "kimi-acp",
		harnessSessionId: null,
		parentSessionId: null,
		relationType: "root",
		sessionKind: "dialog",
		source: "paradev",
		sourceSessionId: null,
		sourceAgentId: null,
		importBatchId: null,
		sourcePath: null,
		contentHash: null,
		projectId: "project-1",
		repositoryPaths: [],
		agentConfigId: null,
		launchTerminalId: null,
		epoch: "e1",
		status: "idle",
		title: null,
		customTitle: null,
		queuedCount: 0,
		updatedAt: 1,
		closedAt: null,
		closedByUser: false,
		...patch,
	};
}

describe("parseProjectMap", () => {
	test("extracts labels, keywords and repositories from markdown bullets", () => {
		const entries = parseProjectMap(MAP);
		expect(entries.map((e) => e.label)).toEqual([
			"Инфра",
			"Temporal",
			"Google Ads",
		]);
		expect(entries[0]?.repositories).toEqual(["allpaypayz-api", "deploy"]);
		expect(entries[0]?.keywords).toContain("деплой");
	});
});

describe("auditSessionStructure", () => {
	test("proposes short titles for boilerplate, test and overly long titles", () => {
		const longTitle = `Инфра: ${"очень длинное описание задачи по выкладке сервера ".repeat(2)}`;
		const proposals = auditSessionStructure({
			projectId: "project-1",
			sessions: [
				row("raw", { title: "Continue the work from a previous chat…" }),
				row("test", { title: "тест" }),
				row("long", { title: longTitle }),
				row("lead", { sessionKind: "project_lead", title: null }),
			],
			firstMessageOf: (r) =>
				r.sessionId === "raw" ? "Почини выкладку сервера на team-vm" : null,
		});
		const renames = proposals.filter((p) => p.action === "rename");
		expect(renames.map((p) => p.sessionId).sort()).toEqual(["long", "raw"]);
		expect(renames.find((p) => p.sessionId === "raw")?.suggestedTitle).toBe(
			"Почини выкладку сервера на team-vm",
		);
		expect(
			renames.find((p) => p.sessionId === "long")?.suggestedTitle?.length,
		).toBeLessThanOrEqual(45);
		expect(proposals.some((p) => p.sessionId === "lead")).toBe(false);
	});

	test("reparents root sessions under matching map roots without creating new roots", () => {
		const proposals = auditSessionStructure({
			projectId: "project-1",
			rules: { mapMarkdown: MAP },
			sessions: [
				row("infra-root", { title: "Инфра: выкладки", updatedAt: 1 }),
				row("loose-repo", {
					title: "Правки CI",
					repositoryPaths: ["/work/allpaypayz-api"],
					updatedAt: 2,
				}),
				row("loose-keyword", {
					title: "Переход кампаний Google Ads",
					updatedAt: 3,
				}),
				row("unknown", { title: "Новая идея продукта", updatedAt: 4 }),
			],
		});
		const reparents = proposals.filter((p) => p.action === "reparent");
		expect(reparents.find((p) => p.sessionId === "loose-repo")).toMatchObject({
			suggestedParentId: "infra-root",
			risk: "safe",
		});
		expect(reparents.some((p) => p.sessionId === "loose-keyword")).toBe(false);
		expect(reparents.some((p) => p.sessionId === "unknown")).toBe(false);
	});

	test("reparents keyword matches under existing map roots as needs_approval", () => {
		const proposals = auditSessionStructure({
			projectId: "project-1",
			rules: { mapMarkdown: MAP },
			sessions: [
				row("ads-root", { title: "Google Ads: кампании" }),
				row("loose-ads", { title: "Обновить объявления Google Ads" }),
			],
		});
		expect(proposals.find((p) => p.sessionId === "loose-ads")).toMatchObject({
			action: "reparent",
			suggestedParentId: "ads-root",
			risk: "needs_approval",
		});
	});

	test("fixes orphans, deep nesting, and archives empty technical stubs", () => {
		const proposals = auditSessionStructure({
			projectId: "project-1",
			sessions: [
				row("archived-parent", {
					title: "Старый чат",
					relationType: "archive",
					closedByUser: true,
				}),
				row("orphan", {
					title: "Живая задача",
					parentSessionId: "archived-parent",
					relationType: "subagent",
				}),
				row("l1", { title: "Уровень 1" }),
				row("l2", {
					title: "Уровень 2",
					parentSessionId: "l1",
					relationType: "subagent",
				}),
				row("l3", {
					title: "Уровень 3",
					parentSessionId: "l2",
					relationType: "subagent",
				}),
				row("l4", {
					title: "Уровень 4",
					parentSessionId: "l3",
					relationType: "subagent",
				}),
				row("stub", { title: "3f6e5c7a-1234-4abc-8def-0123456789ab" }),
			],
			hasUserMessages: (r) => r.sessionId !== "stub",
		});
		expect(proposals.find((p) => p.sessionId === "orphan")).toMatchObject({
			action: "reparent",
			suggestedParentId: null,
			risk: "safe",
		});
		expect(proposals.find((p) => p.sessionId === "l4")).toMatchObject({
			action: "reparent",
			suggestedParentId: "l3",
		});
		expect(proposals.find((p) => p.sessionId === "stub")).toMatchObject({
			action: "archive",
			risk: "safe",
		});
	});
});
