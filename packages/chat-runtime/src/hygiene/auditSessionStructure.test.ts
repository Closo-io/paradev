import { describe, expect, test } from "bun:test";
import type { ChatSessionRow } from "../db";
import {
	auditSessionStructure,
	isMapRootTitle,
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
		lastReadAt: null,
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

	test("parses the real Closo markdown table into 13 projects with repositories", () => {
		const table = `
| Сессия | За что отвечает | Код и файлы | id |
|---|---|---|---|
| closo: Серверы и релизы | Серверы и контейнеры, сервер выкладок, релизы dev → прод, доступы и SSO | \`infra-kb\`, \`closo-monitoring\` | \`local_126c\` |
| closo: Продукт и MCP | Агент и кабинет, бэкенд и ML, MCP, Temporal | \`closo-app-backend\`, \`closo-app-frontend\` | \`local_2d79\` |
| closo: Сайт и дизайн | closo.io и CMS, дизайн-система, редизайн | \`closo-marketing-frontend\`, репозиторий дизайн-системы | \`local_231f\` |
| closo: Языки и переводы | Грузинский и другие языки во всех сервисах, реестр языков | реестр \`locales.json\`, i18n в репозиториях | \`local_e970\` |
| closo: Маркетинг | Аудитория, реклама, SEO, соцсети | \`marketing-research\`, SMM-планнер | \`local_62a6\` |
| closo: Платежи | Платёжные провайдеры, заявки и переписка с ними | \`legal-works\`, тексты заявок | \`local_d856\` |
| closo: Клиенты и поддержка | Деск support.closo.io, запросы клиентов | helpdesk-vm, админка | \`local_9906\` |
| closo: Leads и Insights | leads.closo.io и insights.closo.io | leads-vm | \`local_4687\` |
| closo: Тесты и качество | Автотесты, qa.closo.io | \`closo-qa\` | \`local_651c\` |
| closo: Юрлицо и бренд | Товарный знак, LLC в Грузии | документы по знаку и LLC | \`local_ac63\` |
| closo: Атлас и ClickUp | Атлас компании, задачи ClickUp | Атлас, \`clickup-reorg\` | \`local_0d30\` |
| closo: Протокол KNIT | Помощник на сайте | \`closo-assistant\` | \`local_cd82\` |
| closo: Карта сессий | Порядок в сессиях | Этот раздел | \`local_2b20\` |
`;
		const entries = parseProjectMap(table);
		expect(entries).toHaveLength(13);
		expect(isMapRootTitle("closo: Серверы и релизы", entries)).toBe(true);
		expect(isMapRootTitle("closo: Другая задача", entries)).toBe(false);
		const payments = entries.find((e) => e.label === "closo: Платежи");
		expect(payments?.repositories).toEqual(["legal-works"]);
		expect(payments?.keywords).not.toContain("которые");
		const languages = entries.find(
			(e) => e.label === "closo: Языки и переводы",
		);
		expect(languages?.repositories).not.toContain("locales.json");
		expect(languages?.repositories).not.toContain("i18n");
		const mapRoot = entries.find((e) => e.label === "closo: Карта сессий");
		expect(mapRoot?.repositories).toEqual([]);
	});

	test("reparents a root with legal-works under closo: Платежи and never moves map roots", () => {
		const table = `
| Сессия | За что отвечает | Код и файлы | id |
|---|---|---|---|
| closo: Серверы и релизы | Серверы и выкладка | \`infra-kb\` | \`local_1\` |
| closo: Платежи | Платёжные провайдеры | \`legal-works\` | \`local_2\` |
`;
		const proposals = auditSessionStructure({
			projectId: "project-1",
			rules: { mapMarkdown: table },
			sessions: [
				row("infra", { title: "closo: Серверы и релизы" }),
				row("payments", { title: "closo: Платежи" }),
				row("loose-legal", {
					title: "Проверка договора",
					repositoryPaths: ["/Users/u/legal-works"],
				}),
			],
		});
		expect(proposals.find((p) => p.sessionId === "loose-legal")).toMatchObject({
			action: "reparent",
			suggestedParentId: "payments",
			risk: "safe",
			reasonCode: "reparent_map_repo",
		});
		expect(
			proposals.some(
				(p) => p.sessionId === "payments" && p.action === "reparent",
			),
		).toBe(false);
		expect(
			proposals.some((p) => p.sessionId === "infra" && p.action === "reparent"),
		).toBe(false);
	});

	test("ignores customTitle and titles up to 60 chars, and marks longer titles needs_approval", () => {
		const proposals = auditSessionStructure({
			projectId: "project-1",
			sessions: [
				row("custom-52", {
					title: "x".repeat(80),
					customTitle: "К".repeat(52),
				}),
				row("plain-52", { title: "З".repeat(52) }),
				row("plain-80", { title: "Я".repeat(80) }),
			],
		});
		expect(proposals.some((p) => p.sessionId === "custom-52")).toBe(false);
		expect(proposals.some((p) => p.sessionId === "plain-52")).toBe(false);
		expect(proposals.find((p) => p.sessionId === "plain-80")).toMatchObject({
			action: "rename",
			risk: "needs_approval",
			reasonCode: "shorten_title",
		});
	});
});
