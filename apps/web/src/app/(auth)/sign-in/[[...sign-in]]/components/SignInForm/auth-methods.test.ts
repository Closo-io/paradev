import { describe, expect, test } from "bun:test";
import {
	LAST_USED_METHOD_KEY,
	parseCallbackErrorCode,
	readLastUsedMethod,
	rememberLastUsedMethod,
} from "./auth-methods";

function memoryStorage(initial: Record<string, string> = {}) {
	const map = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		},
		map,
	};
}

describe("last-used auth method storage", () => {
	test("round-trips company-sso and rejects unknown values", () => {
		const storage = memoryStorage();
		rememberLastUsedMethod("company-sso", storage);
		expect(storage.map.get(LAST_USED_METHOD_KEY)).toBe("company-sso");
		expect(readLastUsedMethod(storage)).toBe("company-sso");
		expect(
			readLastUsedMethod(memoryStorage({ [LAST_USED_METHOD_KEY]: "claude" })),
		).toBeNull();
	});

	test("tolerates unavailable storage without throwing", () => {
		const broken = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		expect(readLastUsedMethod(broken)).toBeNull();
		expect(readLastUsedMethod(null)).toBeNull();
		expect(() => rememberLastUsedMethod("github", broken)).not.toThrow();
	});
});

describe("parseCallbackErrorCode", () => {
	test("accepts short error codes and rejects injection-shaped strings", () => {
		expect(parseCallbackErrorCode("access_denied")).toBe("access_denied");
		expect(parseCallbackErrorCode("account_not_linked")).toBe(
			"account_not_linked",
		);
		expect(parseCallbackErrorCode("<script>alert(1)</script>")).toBeNull();
		expect(parseCallbackErrorCode("a".repeat(65))).toBeNull();
		expect(parseCallbackErrorCode(null)).toBeNull();
	});
});
