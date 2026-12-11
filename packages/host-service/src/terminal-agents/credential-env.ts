import { CREDENTIAL_HARNESSES } from "@superset/shared/company-workspaces";
import type { ApiClient } from "../types";

const SUPPORTED = new Set<string>(CREDENTIAL_HARNESSES);
const CACHE_TTL_MS = 30_000;

const cache = new Map<string, { at: number; env: Record<string, string> }>();

export function normalizeCredentialHarness(presetOrHarness: string): string {
	if (presetOrHarness.endsWith("-acp")) return presetOrHarness.slice(0, -4);
	return presetOrHarness;
}

export function clearCredentialEnvCacheForTests(): void {
	cache.clear();
}

export async function resolveLaunchCredentialEnv(
	api: ApiClient | undefined,
	options: {
		harness: string;
		sessionProfileId?: string | null;
		timeoutMs?: number;
	},
): Promise<Record<string, string>> {
	const harness = normalizeCredentialHarness(options.harness);
	if (!api || !SUPPORTED.has(harness)) return {};

	const cacheKey = `${harness}:${options.sessionProfileId ?? ""}`;
	const cached = cache.get(cacheKey);
	if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.env;

	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const result = await Promise.race([
			api.credentialProfiles.resolveForLaunch.query({
				harness: harness as (typeof CREDENTIAL_HARNESSES)[number],
				...(options.sessionProfileId
					? { sessionProfileId: options.sessionProfileId }
					: {}),
			}),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), options.timeoutMs ?? 5_000);
			}),
		]);
		if (!result) return {};
		cache.set(cacheKey, { at: Date.now(), env: result.env });
		return result.env;
	} catch (error) {
		console.warn(
			`[credentials] falling back to local sign-in for ${harness}:`,
			error instanceof Error ? error.message : error,
		);
		return {};
	} finally {
		if (timer) clearTimeout(timer);
	}
}
