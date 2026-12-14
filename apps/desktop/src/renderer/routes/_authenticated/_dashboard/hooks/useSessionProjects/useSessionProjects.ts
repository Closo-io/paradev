import type { ChatSessionRow, SessionProjectRow } from "@superset/chat-runtime";
import { errorMessage } from "@superset/i18n/errors";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import {
	extractSessionOpenErrorCode,
	reportSessionOpenError,
} from "renderer/routes/_authenticated/components/SessionOpenErrorDialog";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { navigateToWorkspace } from "../../utils/workspace-navigation";

export type SessionProject = SessionProjectRow;
export type ProjectSession = ChatSessionRow & {
	runCount?: number;
	live?: boolean;
	runningSince?: number | null;
	familySessionIds?: readonly string[];
	hasUserMessages?: boolean;
};

export function useSessionProjects() {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["session-projects", activeHostUrl],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessionProjects.list.query();
		},
		enabled: Boolean(activeHostUrl),
		staleTime: 5_000,
	});
}

export function useProjectSessions(projectId: string, followActivity = false) {
	const { activeHostUrl } = useLocalHostService();
	return useQuery({
		queryKey: ["project-sessions", activeHostUrl, projectId],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessions.listByProject.query({
				projectId,
			});
		},
		enabled: Boolean(activeHostUrl && projectId),
		// Events are primary. Only poll a visible running tree to recover a missed stop.
		refetchInterval: (query) =>
			followActivity &&
			query.state.data?.some(
				(row) =>
					row.live &&
					!row.closedByUser &&
					(row.status === "running" ||
						row.status === "starting" ||
						row.status === "awaiting_input"),
			)
				? 5000
				: false,
	});
}

let openChatRequestSeq = 0;

export function buildChatSessionOpenSearch(sessionId: string): {
	sessionId: string;
	focusRequestId: string;
} {
	return { sessionId, focusRequestId: crypto.randomUUID() };
}

export class SessionOpenError extends Error {
	readonly code: string;
	readonly sessionId: string;
	readonly workspaceId: string;

	constructor(input: {
		code: string;
		message: string;
		sessionId: string;
		workspaceId: string;
	}) {
		super(input.message);
		this.name = "SessionOpenError";
		this.code = input.code;
		this.sessionId = input.sessionId;
		this.workspaceId = input.workspaceId;
	}
}

export async function startChatSessionOpen(input: {
	workspaceId: string;
	sessionId: string;
	navigate: () => Promise<unknown>;
	openTab: () => Promise<unknown>;
	waitBeforeRetry?: () => Promise<unknown>;
}): Promise<{ retried: boolean }> {
	await input.navigate();
	try {
		await input.openTab();
		return { retried: false };
	} catch (error) {
		if (extractSessionOpenErrorCode(error, "") !== "PRECONDITION_FAILED") {
			throw new SessionOpenError({
				code: extractSessionOpenErrorCode(error),
				message: errorMessage(error),
				sessionId: input.sessionId,
				workspaceId: input.workspaceId,
			});
		}
	}
	if (input.waitBeforeRetry) await input.waitBeforeRetry();
	try {
		await input.openTab();
		return { retried: true };
	} catch (error) {
		throw new SessionOpenError({
			code: extractSessionOpenErrorCode(error),
			message: errorMessage(error),
			sessionId: input.sessionId,
			workspaceId: input.workspaceId,
		});
	}
}

export function useOpenChatSession() {
	const { activeHostUrl } = useLocalHostService();
	const navigate = useNavigate();
	const router = useRouter();
	return useCallback(
		async function openChatSession(
			session: Pick<ProjectSession, "scopeId" | "sessionId">,
		): Promise<void> {
			const workspaceId = session.scopeId;
			const sessionId = session.sessionId;
			if (!activeHostUrl) {
				reportSessionOpenError({
					code: "HOST_UNAVAILABLE",
					message: "No active host is connected.",
					sessionId,
					workspaceId,
					retry: () => openChatSession(session),
				});
				return;
			}
			const seq = ++openChatRequestSeq;
			const search = buildChatSessionOpenSearch(sessionId);
			const client = getHostServiceClientByUrl(activeHostUrl);
			try {
				await startChatSessionOpen({
					workspaceId,
					sessionId,
					navigate: () =>
						navigateToWorkspace(workspaceId, navigate, { search }),
					openTab: () =>
						client.panes.newTab.mutate({
							workspaceId,
							sessionId,
							focus: true,
						}),
					waitBeforeRetry: async () => {
						await router.latestLoadPromise;
					},
				});
				if (seq !== openChatRequestSeq) return;
			} catch (error) {
				if (seq !== openChatRequestSeq) return;
				const code =
					error instanceof SessionOpenError
						? error.code
						: extractSessionOpenErrorCode(error);
				// The mounted workspace consumes search.sessionId once its layout row exists.
				if (code === "PRECONDITION_FAILED") return;
				reportSessionOpenError({
					code,
					message: errorMessage(error),
					sessionId,
					workspaceId,
					retry: () => openChatSession(session),
				});
			}
		},
		[activeHostUrl, navigate, router],
	);
}
