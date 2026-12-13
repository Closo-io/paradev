import { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";

import { env } from "@/env";

export const GITHUB_APP_NOT_CONFIGURED =
	"GitHub App is not configured on this server";

const PLACEHOLDER_PATTERN =
	/^(placeholder|changeme|change-me|dummy|fake|xxx+|your[-_].*)$/i;

export function isGithubAppConfigured(config: {
	GH_APP_ID?: string | undefined;
	GH_APP_PRIVATE_KEY?: string | undefined;
}): boolean {
	const appId = config.GH_APP_ID?.trim();
	const privateKey = config.GH_APP_PRIVATE_KEY?.trim();
	return Boolean(
		appId &&
			privateKey &&
			!PLACEHOLDER_PATTERN.test(appId) &&
			!PLACEHOLDER_PATTERN.test(privateKey),
	);
}

type GithubAppConfig = Pick<
	typeof env,
	"GH_APP_ID" | "GH_APP_PRIVATE_KEY" | "GH_WEBHOOK_SECRET"
>;

function buildApp(config: GithubAppConfig) {
	return new App({
		appId: config.GH_APP_ID,
		privateKey: config.GH_APP_PRIVATE_KEY,
		webhooks: { secret: config.GH_WEBHOOK_SECRET },
		Octokit,
	});
}

type GithubApp = ReturnType<typeof buildApp>;

let cachedApp: GithubApp | null = null;

export function getGithubApp(config: GithubAppConfig = env): GithubApp | null {
	if (config === env && cachedApp) return cachedApp;
	if (!isGithubAppConfigured(config)) return null;
	const app = buildApp(config);
	if (config === env) cachedApp = app;
	return app;
}
