import * as Sentry from "@sentry/cloudflare";
import app from "./app";
import type { UsercontentEnv } from "./env";

export { app };

// Exceptions only; no-op until SENTRY_DSN is set.
const sentryOptions = (env: UsercontentEnv): Sentry.CloudflareOptions => ({
	dsn: env.SENTRY_DSN,
	sendDefaultPii: false,
	integrations: (defaults) =>
		defaults.filter((integration) => integration.name !== "Console"),
});

export default Sentry.withSentry(sentryOptions, {
	fetch: app.fetch,
} satisfies ExportedHandler<UsercontentEnv>);
