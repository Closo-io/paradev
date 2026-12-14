import type { AppRouter as HostServiceRouter } from "@superset/host-service/trpc";
import { readPublicEnv } from "@superset/shared/public-env";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import SuperJSON from "superjson";
import { isProcessAlive, readManifest } from "./host/manifest";

/** Long enough for the host to refresh its token over the network first. */
const HOST_API_TOKEN_TIMEOUT_MS = 5_000;

export type HostApiCredentials = {
	token: string;
	apiUrl: string | null;
};

/**
 * In a Paradev terminal, the API token and API URL of the account that runs
 * the workspace's host, so the CLI acts as that account and not its own login.
 * `apiUrl` is null when the host predates returning it. Null outside a
 * workspace, or when the host is down or too old to give a token.
 */
export async function readHostApiCredentials(
	timeoutMs = HOST_API_TOKEN_TIMEOUT_MS,
): Promise<HostApiCredentials | null> {
	const organizationId = readPublicEnv("ORGANIZATION_ID")?.trim();
	if (!organizationId || !readPublicEnv("WORKSPACE_ID")) return null;
	if (readPublicEnv("SANDBOX_WORKSPACE_ID")) return null;

	const manifest = readManifest(organizationId);
	if (!manifest || !isProcessAlive(manifest.pid)) return null;

	const host = createTRPCClient<HostServiceRouter>({
		links: [
			httpBatchLink({
				url: `${manifest.endpoint}/trpc`,
				transformer: SuperJSON,
				headers: { Authorization: `Bearer ${manifest.authToken}` },
			}),
		],
	});
	try {
		const result = await host.host.apiToken.query(undefined, {
			signal: AbortSignal.timeout(timeoutMs),
		});
		const apiUrl =
			typeof result.apiUrl === "string" ? result.apiUrl.trim() : "";
		return {
			token: result.token,
			apiUrl: apiUrl ? apiUrl.replace(/\/+$/, "") : null,
		};
	} catch {
		return null;
	}
}

export async function readHostApiToken(
	timeoutMs = HOST_API_TOKEN_TIMEOUT_MS,
): Promise<string | null> {
	return (await readHostApiCredentials(timeoutMs))?.token ?? null;
}
