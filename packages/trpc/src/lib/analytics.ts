import { PostHog } from "posthog-node";
import { env } from "../env";

const DISABLED_KEYS = new Set([
	"phc_selfhosted_disabled",
	"phc_placeholder",
	"placeholder",
]);

export function isPostHogDisabled(
	key: string | undefined,
	envLike: NodeJS.ProcessEnv = process.env,
): boolean {
	const trimmed = key?.trim();
	const dnt = envLike.DO_NOT_TRACK?.trim().toLowerCase();
	const doNotTrack = Boolean(dnt) && dnt !== "0" && dnt !== "false";
	return (
		!trimmed ||
		DISABLED_KEYS.has(trimmed) ||
		Boolean(envLike.PARADEV_DISABLE_TELEMETRY?.trim()) ||
		doNotTrack
	);
}

function createDisabledClient() {
	return {
		capture: (_event: unknown): void => undefined,
		identify: (_event: unknown): void => undefined,
		isFeatureEnabled: async (
			..._args: unknown[]
		): Promise<boolean | undefined> => false,
		getFeatureFlagPayload: async (
			..._args: unknown[]
		): Promise<Awaited<ReturnType<PostHog["getFeatureFlagPayload"]>>> =>
			undefined,
		getAllFlags: async (
			..._args: unknown[]
		): Promise<Record<string, boolean | string>> => ({}),
		flush: async (): Promise<void> => {},
		shutdown: async (): Promise<void> => {},
	};
}

export type AnalyticsClient = Pick<
	PostHog,
	| "capture"
	| "identify"
	| "isFeatureEnabled"
	| "getFeatureFlagPayload"
	| "getAllFlags"
	| "flush"
	| "shutdown"
>;

// Singleton — all server-side product event captures go through this client.
// Lazily constructed on first use so self-hosted builds without a PostHog key
// don't throw on import. flushAt: 1, flushInterval: 0 avoids losing events on
// short-lived serverless invocations.
let realClient: PostHog | null = null;
const disabledClient = createDisabledClient();

function activeClient(): AnalyticsClient {
	if (isPostHogDisabled(env.NEXT_PUBLIC_POSTHOG_KEY)) return disabledClient;
	realClient ??= new PostHog(env.NEXT_PUBLIC_POSTHOG_KEY, {
		host: env.NEXT_PUBLIC_POSTHOG_HOST,
		flushAt: 1,
		flushInterval: 0,
		featureFlagsRequestTimeoutMs: 10_000,
	});
	return realClient;
}

export const posthog: AnalyticsClient = {
	capture: (...args) => activeClient().capture(...args),
	identify: (...args) => activeClient().identify(...args),
	isFeatureEnabled: (...args) => activeClient().isFeatureEnabled(...args),
	getFeatureFlagPayload: (...args) =>
		activeClient().getFeatureFlagPayload(...args),
	getAllFlags: (async (...args: unknown[]) =>
		(
			activeClient().getAllFlags as (
				...a: unknown[]
			) => Promise<Record<string, boolean | string>>
		)(...args)) as AnalyticsClient["getAllFlags"],
	flush: () => activeClient().flush(),
	shutdown: () => activeClient().shutdown(),
};
