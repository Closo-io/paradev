export interface OrgActivitySummary {
	running: number;
	needsInput: number;
	attention: boolean;
	completed: number;
	firstAttentionSessionId: string | null;
	firstCompletedSessionId: string | null;
}

export interface LocalOrgHostTarget {
	organizationId: string;
	port: number;
	secret: string;
}

export async function fetchOrgActivitySummaries(
	targets: readonly LocalOrgHostTarget[],
	options: {
		timeoutMs?: number;
		fetchImpl?: typeof fetch;
	} = {},
): Promise<Record<string, OrgActivitySummary>> {
	const { timeoutMs = 1500, fetchImpl = fetch } = options;
	const entries = await Promise.all(
		targets.map(async ({ organizationId, port, secret }) => {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), timeoutMs);
			try {
				const response = await fetchImpl(
					`http://127.0.0.1:${port}/trpc/sessions/activitySummary`,
					{
						headers: { Authorization: `Bearer ${secret}` },
						signal: controller.signal,
					},
				);
				if (!response.ok) return null;
				const body = (await response.json()) as {
					result?: { data?: { json?: Partial<OrgActivitySummary> } };
				};
				const data = body.result?.data?.json;
				if (!data || typeof data.running !== "number") return null;
				return [
					organizationId,
					{
						running: data.running,
						needsInput: data.needsInput ?? 0,
						attention: data.attention ?? Boolean(data.firstAttentionSessionId),
						completed: data.completed ?? 0,
						firstAttentionSessionId: data.firstAttentionSessionId ?? null,
						firstCompletedSessionId: data.firstCompletedSessionId ?? null,
					},
				] as const;
			} catch {
				return null;
			} finally {
				clearTimeout(timer);
			}
		}),
	);
	return Object.fromEntries(entries.filter((entry) => entry !== null));
}
