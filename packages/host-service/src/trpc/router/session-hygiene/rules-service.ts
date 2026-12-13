import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
	chatSessionsLocal,
	type SessionAutoFixMode,
	sessionProjectRules,
	sessionProjects,
} from "@superset/chat-runtime";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { HostServiceContext } from "../../../types";
import { requireChatRuntime } from "../sessions/session-service";

const MAX_CLAUDE_MD_BYTES = 128_000;

const rulesPatchSchema = z.object({
	businessPrefix: z.string().trim().max(60).optional(),
	mapMarkdown: z.string().max(50_000).optional(),
	customInstructions: z.string().max(20_000).optional(),
	autoFixMode: z.enum(["off", "suggest", "auto_safe"]).optional(),
	auditIntervalMinutes: z.number().int().min(0).max(10_080).optional(),
});
export type SessionRulesPatch = z.infer<typeof rulesPatchSchema>;

function extractSessionMapFromClaudeMd(markdown: string): string {
	const lines = markdown.split(/\r?\n/);
	const start = lines.findIndex((line) =>
		/^#{1,4}\s+.*(карта\s+сесси|session\s+map|дерево\s+сесси|иерархи[яи]\s+сесси)/i.test(
			line.trim(),
		),
	);
	if (start === -1) return "";
	const collected: string[] = [];
	for (let index = start + 1; index < lines.length; index++) {
		const line = lines[index] ?? "";
		if (/^#{1,3}\s+/.test(line)) break;
		collected.push(line);
		if (collected.length > 120) break;
	}
	return collected.join("\n").trim();
}

function readProjectClaudeMap(projectPath: string): string {
	for (const relative of ["CLAUDE.md", ".claude/CLAUDE.md"]) {
		const candidate = join(projectPath, relative);
		try {
			if (
				!existsSync(candidate) ||
				statSync(candidate).size > MAX_CLAUDE_MD_BYTES
			)
				continue;
			const section = extractSessionMapFromClaudeMd(
				readFileSync(candidate, "utf-8"),
			);
			if (section) return section;
		} catch {}
	}
	return "";
}

export function requireSessionProject(
	ctx: HostServiceContext,
	projectId: string,
) {
	const project = requireChatRuntime(ctx)
		.db.select()
		.from(sessionProjects)
		.where(eq(sessionProjects.id, projectId))
		.get();
	if (!project)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Session project ${projectId} not found`,
		});
	return project;
}

export function getSessionRules(ctx: HostServiceContext, projectId: string) {
	const project = requireSessionProject(ctx, projectId);
	const stored = requireChatRuntime(ctx)
		.db.select()
		.from(sessionProjectRules)
		.where(eq(sessionProjectRules.projectId, projectId))
		.get();
	if (stored) return { ...stored, isDefault: false };

	const roots = requireChatRuntime(ctx)
		.db.select({ title: chatSessionsLocal.title })
		.from(chatSessionsLocal)
		.where(
			and(
				eq(chatSessionsLocal.projectId, projectId),
				isNull(chatSessionsLocal.parentSessionId),
				ne(chatSessionsLocal.relationType, "archive"),
				ne(chatSessionsLocal.sessionKind, "agent_run"),
			),
		)
		.orderBy(asc(chatSessionsLocal.updatedAt))
		.all();
	const labels = [
		...new Set(
			roots
				.map((row) => row.title?.split(":")[0]?.trim())
				.filter((label): label is string =>
					Boolean(label && label.length <= 40),
				),
		),
	];
	const repoNote = project.repositoryPaths.length
		? ` (repos: ${project.repositoryPaths.map((path) => path.split("/").at(-1)).join(", ")})`
		: "";
	const generatedMap = labels
		.map((label) => `- ${label}: ${repoNote}`)
		.join("\n");
	const claudeMap = readProjectClaudeMap(project.path);
	return {
		projectId,
		businessPrefix: "",
		mapMarkdown: claudeMap || generatedMap,
		customInstructions: "",
		autoFixMode: "auto_safe" as SessionAutoFixMode,
		auditIntervalMinutes: 60,
		createdAt: 0,
		updatedAt: 0,
		isDefault: true,
	};
}

export function upsertSessionRules(
	ctx: HostServiceContext,
	projectId: string,
	rawPatch: SessionRulesPatch,
) {
	requireSessionProject(ctx, projectId);
	const patch = rulesPatchSchema.parse(rawPatch);
	const current = getSessionRules(ctx, projectId);
	const now = Date.now();
	const row = {
		projectId,
		businessPrefix: patch.businessPrefix ?? current.businessPrefix,
		mapMarkdown: patch.mapMarkdown ?? current.mapMarkdown,
		customInstructions: patch.customInstructions ?? current.customInstructions,
		autoFixMode: patch.autoFixMode ?? current.autoFixMode,
		auditIntervalMinutes:
			patch.auditIntervalMinutes ?? current.auditIntervalMinutes,
		createdAt: current.createdAt || now,
		updatedAt: now,
	};
	requireChatRuntime(ctx)
		.db.insert(sessionProjectRules)
		.values(row)
		.onConflictDoUpdate({
			target: sessionProjectRules.projectId,
			set: {
				businessPrefix: row.businessPrefix,
				mapMarkdown: row.mapMarkdown,
				customInstructions: row.customInstructions,
				autoFixMode: row.autoFixMode,
				auditIntervalMinutes: row.auditIntervalMinutes,
				updatedAt: now,
			},
		})
		.run();
	return { ...row, isDefault: false };
}
