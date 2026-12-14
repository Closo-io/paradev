import { afterEach, describe, expect, test } from "bun:test";
import {
	extractSessionOpenErrorCode,
	reportSessionOpenError,
	useSessionOpenErrorStore,
} from "./session-open-error-store";

afterEach(() => {
	useSessionOpenErrorStore.getState().close();
});

describe("session-open-error-store", () => {
	test("extracts TRPC data.code, direct code, or a fallback", () => {
		expect(
			extractSessionOpenErrorCode({ data: { code: "PRECONDITION_FAILED" } }),
		).toBe("PRECONDITION_FAILED");
		expect(extractSessionOpenErrorCode({ code: "NOT_FOUND" })).toBe(
			"NOT_FOUND",
		);
		expect(extractSessionOpenErrorCode(new Error("boom"))).toBe("OPEN_FAILED");
	});

	test("opens with error details and closes", () => {
		reportSessionOpenError({
			code: "SESSION_NOT_FOUND",
			message: "missing",
			sessionId: "sess-1",
			workspaceId: "ws-1",
		});
		const state = useSessionOpenErrorStore.getState();
		expect(state.isOpen).toBe(true);
		expect(state.error).toMatchObject({
			code: "SESSION_NOT_FOUND",
			sessionId: "sess-1",
			workspaceId: "ws-1",
		});
		state.close();
		expect(useSessionOpenErrorStore.getState().isOpen).toBe(false);
	});
});
