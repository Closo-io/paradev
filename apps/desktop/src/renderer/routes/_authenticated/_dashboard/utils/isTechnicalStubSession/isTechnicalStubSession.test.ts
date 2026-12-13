import { describe, expect, test } from "bun:test";
import {
	isTechnicalStubSession,
	partitionTechnicalStubSessions,
} from "./isTechnicalStubSession";

describe("isTechnicalStubSession", () => {
	test("collapses only confirmed-empty UUID or untitled root dialogs", () => {
		expect(
			isTechnicalStubSession({
				sessionKind: "dialog",
				parentSessionId: null,
				title: "02571169-ce39-4a11-9c22-111111111111",
				hasUserMessages: false,
			}),
		).toBe(true);
		expect(
			isTechnicalStubSession({
				sessionKind: "dialog",
				parentSessionId: null,
				title: null,
				hasUserMessages: false,
			}),
		).toBe(true);
	});

	test("never hides sessions that have real user messages, custom titles, or sub-sessions", () => {
		const uuid = "02571169-ce39-4a11-9c22-111111111111";
		expect(
			isTechnicalStubSession({
				sessionKind: "dialog",
				parentSessionId: null,
				title: uuid,
				hasUserMessages: true,
			}),
		).toBe(false);
		expect(
			isTechnicalStubSession({
				sessionKind: "dialog",
				parentSessionId: null,
				title: null,
				hasUserMessages: undefined,
			}),
		).toBe(false);
		expect(
			isTechnicalStubSession({
				sessionKind: "dialog",
				parentSessionId: null,
				title: null,
				customTitle: "My chat",
				hasUserMessages: false,
			}),
		).toBe(false);
		expect(
			isTechnicalStubSession({
				sessionKind: "dialog",
				parentSessionId: "parent",
				title: uuid,
				hasUserMessages: false,
			}),
		).toBe(false);
	});

	test("partitions lists into visible and technical sessions", () => {
		const result = partitionTechnicalStubSessions([
			{
				sessionId: "real",
				sessionKind: "dialog",
				parentSessionId: null,
				title: "Ты живой?",
				hasUserMessages: true,
			},
			{
				sessionId: "stub",
				sessionKind: "dialog",
				parentSessionId: null,
				title: "02571169-ce39-4a11-9c22-111111111111",
				hasUserMessages: false,
			},
		]);
		expect(result.visible.map((row) => row.sessionId)).toEqual(["real"]);
		expect(result.technical.map((row) => row.sessionId)).toEqual(["stub"]);
	});
});
