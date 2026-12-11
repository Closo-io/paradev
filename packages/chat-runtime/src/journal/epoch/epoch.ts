import { randomUUID } from "node:crypto";
import type { SessionHierarchy, SessionStatus } from "@superset/chat/protocol";
import type { ChatDb, SessionKind } from "../../db";
import {
	insertSessionRow,
	readSessionRow,
	resetSessionForEpoch,
} from "../../projection";
import { latestSeq } from "../../replay";

export type ChatSessionInit = {
	sessionId: string;
	scopeId: string;
	harness: string;
	agentConfigId?: string | null;
	launchTerminalId?: string | null;
	harnessSessionId?: string | null;
	status?: SessionStatus;
	title?: string | null;
	hierarchy?: SessionHierarchy;
	projectId?: string | null;
	repositoryPaths?: string[];
	sessionKind?: SessionKind;
	updatedAt?: number;
};

export type OpenedEpoch = {
	epoch: string;
	minted: boolean;
};

export function mintEpoch(): string {
	return randomUUID();
}

export function openEpoch(db: ChatDb, init: ChatSessionInit): OpenedEpoch {
	const row = readSessionRow(db, init.sessionId);

	if (!row) {
		const epoch = mintEpoch();
		insertSessionRow(db, {
			sessionId: init.sessionId,
			scopeId: init.scopeId,
			harness: init.harness,
			agentConfigId: init.agentConfigId ?? null,
			launchTerminalId: init.launchTerminalId ?? null,
			harnessSessionId: init.harnessSessionId ?? null,
			parentSessionId: init.hierarchy?.parentSessionId ?? null,
			relationType: init.hierarchy?.relationType ?? "root",
			sessionKind:
				init.sessionKind ??
				(init.hierarchy?.sourceAgentId ? "agent_run" : "dialog"),
			source: init.hierarchy?.source ?? "paradev",
			sourceSessionId: init.hierarchy?.sourceSessionId ?? null,
			sourceAgentId: init.hierarchy?.sourceAgentId ?? null,
			importBatchId: init.hierarchy?.importBatchId ?? null,
			sourcePath: init.hierarchy?.sourcePath ?? null,
			contentHash: init.hierarchy?.contentHash ?? null,
			projectId: init.projectId ?? null,
			repositoryPaths: init.repositoryPaths ?? [],
			epoch,
			status: init.status ?? "starting",
			title: init.title ?? null,
			queuedCount: 0,
			updatedAt: Date.now(),
			closedAt: null,
		});
		return { epoch, minted: true };
	}

	if (latestSeq(db, init.sessionId, row.epoch) > 0) {
		return { epoch: row.epoch, minted: false };
	}

	const epoch = mintEpoch();
	resetSessionForEpoch(
		db,
		init.sessionId,
		epoch,
		init.status ?? "starting",
		Date.now(),
		init.agentConfigId ?? null,
	);
	return { epoch, minted: true };
}
