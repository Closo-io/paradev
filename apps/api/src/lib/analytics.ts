import { PostHog } from "posthog-node";
import { env } from "@/env";

function isPostHogDisabled(key: string | undefined): boolean {
	const trimmed = key?.trim();
	const dnt = process.env.DO_NOT_TRACK?.trim().toLowerCase();
	return (
		!trimmed ||
		["phc_selfhosted_disabled", "phc_placeholder", "placeholder"].includes(
			trimmed,
		) ||
		(Boolean(dnt) && dnt !== "0" && dnt !== "false")
	);
}

type ApiAnalyticsClient = Pick<
	PostHog,
	| "capture"
	| "identify"
	| "getFeatureFlag"
	| "isFeatureEnabled"
	| "flush"
	| "shutdown"
>;

let realClient: PostHog | null = null;
const disabledClient: ApiAnalyticsClient = {
	capture: () => undefined,
	identify: () => undefined,
	getFeatureFlag: async () => undefined,
	isFeatureEnabled: async () => false,
	flush: async () => {},
	shutdown: async () => {},
};

function activeClient(): ApiAnalyticsClient {
	if (isPostHogDisabled(env.NEXT_PUBLIC_POSTHOG_KEY)) return disabledClient;
	realClient ??= new PostHog(env.NEXT_PUBLIC_POSTHOG_KEY, {
		host: env.NEXT_PUBLIC_POSTHOG_HOST,
		flushAt: 1,
		flushInterval: 0,
	});
	return realClient;
}

export const posthog: ApiAnalyticsClient = {
	capture: (...args) => activeClient().capture(...args),
	identify: (...args) => activeClient().identify(...args),
	getFeatureFlag: (...args) => activeClient().getFeatureFlag(...args),
	isFeatureEnabled: (...args) => activeClient().isFeatureEnabled(...args),
	flush: () => activeClient().flush(),
	shutdown: () => activeClient().shutdown(),
};
