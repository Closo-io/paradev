import type {
	SessionAuditProposal,
	SessionAutoFixMode,
} from "@superset/chat-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export type { SessionAuditProposal, SessionAutoFixMode };

export type SessionRulesDraft = {
	businessPrefix: string;
	mapMarkdown: string;
	customInstructions: string;
	autoFixMode: SessionAutoFixMode;
	auditIntervalMinutes: number;
};

export function isUnsupportedHygieneHost(error: unknown): boolean {
	return (
		error instanceof TRPCClientError &&
		/No procedure|NOT_FOUND/i.test(error.message)
	);
}

export function useSessionRules(projectId: string) {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["session-rules", activeHostUrl, projectId],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(activeHostUrl).sessionRules.get.query({
				projectId,
			});
		},
		enabled: Boolean(activeHostUrl && projectId),
		placeholderData: (previous) => previous,
	});
}

export function useSessionChanges(projectId: string, limit = 10) {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["session-hygiene-changes", activeHostUrl, projectId, limit],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessionHygiene.changes.query({
				projectId,
				limit,
			});
		},
		enabled: Boolean(activeHostUrl && projectId),
		placeholderData: (previous) => previous,
	});
}

export function useSessionChangeSet(changeSetId: string | undefined) {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["session-hygiene-change-set", activeHostUrl, changeSetId],
		queryFn: () => {
			if (!activeHostUrl || !changeSetId) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessionHygiene.getChangeSet.query({ changeSetId });
		},
		enabled: Boolean(activeHostUrl && changeSetId),
	});
}

export function useSessionHygieneActions(projectId: string) {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const client = activeHostUrl
		? getHostServiceClientByUrl(activeHostUrl)
		: null;

	const invalidate = useCallback(async () => {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: ["session-hygiene-changes"] }),
			queryClient.invalidateQueries({
				queryKey: ["session-hygiene-change-set"],
			}),
			queryClient.invalidateQueries({ queryKey: ["session-rules"] }),
			queryClient.invalidateQueries({ queryKey: ["project-sessions"] }),
			queryClient.invalidateQueries({ queryKey: ["session-projects"] }),
		]);
	}, [queryClient]);

	const saveRules = useMutation({
		mutationFn: (draft: SessionRulesDraft) => {
			if (!client) throw new Error("No active host");
			return client.sessionRules.update.mutate({ projectId, ...draft });
		},
		onSuccess: () => void invalidate(),
	});

	const audit = useMutation({
		mutationFn: () => {
			if (!client) throw new Error("No active host");
			return client.sessionHygiene.audit.mutate({ projectId });
		},
	});

	const applyFixes = useMutation({
		mutationFn: (proposals: SessionAuditProposal[]) => {
			if (!client) throw new Error("No active host");
			return client.sessionHygiene.applyFixes.mutate({
				projectId,
				proposals,
				actor: "user",
			});
		},
		onSuccess: () => void invalidate(),
	});

	const undoItem = useMutation({
		mutationFn: (changeItemId: string) => {
			if (!client) throw new Error("No active host");
			return client.sessionHygiene.undoItem.mutate({ changeItemId });
		},
		onSuccess: () => void invalidate(),
	});

	const undoSet = useMutation({
		mutationFn: (changeSetId: string) => {
			if (!client) throw new Error("No active host");
			return client.sessionHygiene.undoSet.mutate({ changeSetId });
		},
		onSuccess: () => void invalidate(),
	});

	return { saveRules, audit, applyFixes, undoItem, undoSet };
}
