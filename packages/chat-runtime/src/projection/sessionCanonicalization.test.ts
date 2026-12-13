import { describe, expect, test } from "bun:test";
import type { SessionCanonicalRow } from "./sessionCanonicalization";
import {
	canonicalizeSessionFamilies,
	isBoilerplateSessionTitle,
} from "./sessionCanonicalization";

function row(
	sessionId: string,
	patch: Partial<SessionCanonicalRow> = {},
): SessionCanonicalRow {
	return {
		sessionId,
		parentSessionId: null,
		harnessSessionId: null,
		sourceSessionId: null,
		sourceAgentId: null,
		sessionKind: "dialog",
		relationType: "root",
		customTitle: null,
		title: null,
		closedByUser: false,
		updatedAt: 1,
		...patch,
	};
}

describe("canonicalizeSessionFamilies", () => {
	test("picks the named epoch of a continuation chain and keeps children attached", () => {
		const result = canonicalizeSessionFamilies([
			row("a", { harnessSessionId: "native-1", updatedAt: 1 }),
			row("b", {
				harnessSessionId: "native-1",
				parentSessionId: "a",
				relationType: "continuation",
				updatedAt: 2,
			}),
			row("p", { title: "Инфра", updatedAt: 1 }),
			row("c", {
				harnessSessionId: "native-1",
				parentSessionId: "p",
				relationType: "continuation",
				title: "Temporal: переход",
				updatedAt: 3,
			}),
			row("c1", {
				parentSessionId: "a",
				relationType: "subagent",
				title: "Инфра: сервер выкладок",
				updatedAt: 2,
			}),
		]);
		expect(result.rows.map((r) => r.sessionId).sort()).toEqual([
			"c",
			"c1",
			"p",
		]);
		const c = result.rows.find((r) => r.sessionId === "c");
		const c1 = result.rows.find((r) => r.sessionId === "c1");
		expect(c).toMatchObject({
			title: "Temporal: переход",
			parentSessionId: "p",
		});
		expect(c1).toMatchObject({
			title: "Инфра: сервер выкладок",
			parentSessionId: "c",
		});
	});

	test("resolves a same-family parent chain to null instead of a self-parent", () => {
		const result = canonicalizeSessionFamilies([
			row("a", { harnessSessionId: "native-1", updatedAt: 1 }),
			row("b", {
				harnessSessionId: "native-1",
				parentSessionId: "a",
				relationType: "continuation",
				title: "Real name",
				updatedAt: 5,
			}),
		]);
		expect(result.rows).toHaveLength(1);
		expect(result.rows[0]).toMatchObject({
			sessionId: "b",
			title: "Real name",
			parentSessionId: null,
			relationType: "root",
		});
	});

	test("prefers an open named session over a closed unnamed duplicate", () => {
		const result = canonicalizeSessionFamilies([
			row("old", {
				harnessSessionId: "native-1",
				closedByUser: true,
				updatedAt: 10,
			}),
			row("open", { harnessSessionId: "native-1", updatedAt: 2 }),
			row("named", {
				harnessSessionId: "native-1",
				customTitle: "API: миграция",
				updatedAt: 1,
			}),
		]);
		expect(result.rows.map((r) => r.sessionId)).toEqual(["named"]);
	});

	test("ignores boilerplate continuation and background titles", () => {
		expect(
			isBoilerplateSessionTitle("Continue the work from a previous chat…"),
		).toBe(true);
		expect(isBoilerplateSessionTitle("Background (from the session abc)")).toBe(
			true,
		);
		expect(
			isBoilerplateSessionTitle("3f6e5c7a-1234-4abc-8def-0123456789ab"),
		).toBe(true);
		const result = canonicalizeSessionFamilies([
			row("old", { harnessSessionId: "n", updatedAt: 1 }),
			row("boiler", {
				harnessSessionId: "n",
				title: "Continue the work from a previous Claude chat…",
				updatedAt: 9,
			}),
			row("named", {
				harnessSessionId: "n",
				title: "Отчёт по проекту",
				updatedAt: 2,
			}),
		]);
		expect(result.rows[0]).toMatchObject({
			sessionId: "named",
			title: "Отчёт по проекту",
		});
	});

	test("keeps the project lead canonical and keeps fully archived families archived", () => {
		const lead = canonicalizeSessionFamilies(
			[
				row("lead", { sessionKind: "project_lead", updatedAt: 1 }),
				row("newer", {
					parentSessionId: "lead",
					relationType: "continuation",
					title: "Newer title",
					updatedAt: 5,
				}),
			],
			{ leadSessionId: "lead" },
		);
		expect(lead.rows.map((r) => r.sessionId)).toEqual(["lead"]);

		const archived = canonicalizeSessionFamilies([
			row("old-open", { harnessSessionId: "n", updatedAt: 1 }),
			row("arch", {
				harnessSessionId: "n",
				relationType: "archive",
				closedByUser: true,
				updatedAt: 5,
			}),
		]);
		expect(archived.rows[0]).toMatchObject({
			sessionId: "arch",
			relationType: "archive",
		});
	});
});
