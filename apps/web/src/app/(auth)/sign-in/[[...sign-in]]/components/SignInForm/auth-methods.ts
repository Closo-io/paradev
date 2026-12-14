export const LAST_USED_METHOD_KEY = "superset-last-auth-method";
const ERROR_CODE = /^[A-Za-z0-9_-]{1,64}$/;

export type AuthMethod = "github" | "google" | "dev" | "company-sso";

function defaultStorage(): Storage | null {
	try {
		return typeof window === "undefined" ? null : window.localStorage;
	} catch {
		return null;
	}
}

export function readLastUsedMethod(
	storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): AuthMethod | null {
	try {
		const stored = storage?.getItem(LAST_USED_METHOD_KEY);
		return stored === "github" ||
			stored === "google" ||
			stored === "dev" ||
			stored === "company-sso"
			? stored
			: null;
	} catch {
		return null;
	}
}

export function rememberLastUsedMethod(
	method: AuthMethod,
	storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
	try {
		storage?.setItem(LAST_USED_METHOD_KEY, method);
	} catch {
		// localStorage unavailable; skip persisting
	}
}

export function parseCallbackErrorCode(param: string | null): string | null {
	return param && ERROR_CODE.test(param) ? param : null;
}
