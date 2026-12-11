import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
} from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export function useLocalStoredChatSnapshot(
	workspaceId: string,
	sessionId: string | null,
	enabled: boolean,
): SessionSnapshot | null | undefined {
	const { activeHostUrl } = useLocalHostService();
	const query = useQuery({
		queryKey: [
			"local-stored-chat-snapshot",
			activeHostUrl,
			workspaceId,
			sessionId,
		],
		queryFn: async () => {
			if (!activeHostUrl || !sessionId) return null;
			const page = await getHostServiceClientByUrl(
				activeHostUrl,
			).sessions.read.query({
				workspaceId,
				sessionId,
				limit: 500,
			});
			if (!page.ok || page.envelopes.length === 0) return null;
			return reduceMany(emptySnapshot(), page.envelopes);
		},
		enabled: enabled && Boolean(activeHostUrl && sessionId),
		staleTime: 15_000,
	});
	if (!enabled) return null;
	if (query.isPending) return undefined;
	return query.data ?? null;
}
