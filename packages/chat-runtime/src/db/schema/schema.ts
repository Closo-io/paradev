import type { SessionStatus } from "@superset/chat/protocol";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

export const CHAT_DB_FILENAME = "chat.db";

export const chatJournal = sqliteTable(
	"chat_journal",
	{
		sessionId: text("session_id").notNull(),
		epoch: text().notNull(),
		seq: integer().notNull(),
		ts: integer().notNull(),
		eventJson: text("event_json").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.sessionId, table.epoch, table.seq] }),
	],
);

export type SessionRelationType =
	| "root"
	| "fork"
	| "subagent"
	| "workflow"
	| "continuation"
	| "archive";

export type SessionAutoFixMode = "off" | "suggest" | "auto_safe";
export type SessionChangeActor = "lead" | "automation" | "user";
export type SessionChangeAction =
	| "rename"
	| "reparent"
	| "archive"
	| "unarchive";

export type SessionKind =
	| "dialog"
	| "agent_run"
	| "project_lead"
	| "company_lead";

export type CompanyDirectorPlanStatus =
	| "proposed"
	| "applied"
	| "dismissed"
	| "undone";

export const sessionProjects = sqliteTable(
	"session_projects",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		path: text("path").notNull(),
		repositoryPaths: text("repository_paths", { mode: "json" })
			.$type<string[]>()
			.notNull()
			.default([]),
		leadSessionId: text("lead_session_id"),
		icon: text("icon"),
		iconUrl: text("icon_url"),
		color: text("color"),
		createdAt: integer("created_at").notNull(),
		updatedAt: integer("updated_at").notNull(),
	},
	(table) => [index("session_projects_path_idx").on(table.path)],
);

export const chatSessionsLocal = sqliteTable(
	"chat_sessions_local",
	{
		sessionId: text("session_id").primaryKey(),
		scopeId: text("scope_id").notNull(),
		harness: text().notNull(),
		harnessSessionId: text("harness_session_id"),
		parentSessionId: text("parent_session_id"),
		relationType: text("relation_type")
			.$type<SessionRelationType>()
			.notNull()
			.default("root"),
		sessionKind: text("session_kind")
			.$type<SessionKind>()
			.notNull()
			.default("dialog"),
		source: text("source").notNull().default("paradev"),
		sourceSessionId: text("source_session_id"),
		sourceAgentId: text("source_agent_id"),
		importBatchId: text("import_batch_id"),
		sourcePath: text("source_path"),
		contentHash: text("content_hash"),
		projectId: text("project_id"),
		repositoryPaths: text("repository_paths", { mode: "json" })
			.$type<string[]>()
			.notNull()
			.default([]),
		/** The host agent config the chat launched with; its env picks the account. */
		agentConfigId: text("agent_config_id"),
		launchTerminalId: text("terminal_id"),
		epoch: text().notNull(),
		status: text().$type<SessionStatus>().notNull(),
		title: text(),
		customTitle: text("custom_title"),
		queuedCount: integer("queued_count").notNull().default(0),
		updatedAt: integer("updated_at").notNull(),
		closedAt: integer("closed_at").default(0),
		closedByUser: integer("closed_by_user", { mode: "boolean" })
			.notNull()
			.default(false),
		lastReadAt: integer("last_read_at"),
	},
	(table) => [
		index("chat_sessions_local_scope_id_idx").on(table.scopeId),
		index("chat_sessions_local_parent_id_idx").on(table.parentSessionId),
		index("chat_sessions_local_import_batch_id_idx").on(table.importBatchId),
		index("chat_sessions_local_project_id_idx").on(table.projectId),
	],
);

export const sessionProjectRules = sqliteTable("session_project_rules", {
	projectId: text("project_id")
		.primaryKey()
		.references(() => sessionProjects.id, { onDelete: "cascade" }),
	businessPrefix: text("business_prefix").notNull().default(""),
	mapMarkdown: text("map_markdown").notNull().default(""),
	customInstructions: text("custom_instructions").notNull().default(""),
	autoFixMode: text("auto_fix_mode")
		.$type<SessionAutoFixMode>()
		.notNull()
		.default("auto_safe"),
	auditIntervalMinutes: integer("audit_interval_minutes").notNull().default(60),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
});

export const sessionChangeSets = sqliteTable(
	"session_change_sets",
	{
		id: text("id").primaryKey(),
		projectId: text("project_id")
			.notNull()
			.references(() => sessionProjects.id, { onDelete: "cascade" }),
		actor: text("actor").$type<SessionChangeActor>().notNull(),
		summary: text("summary").notNull(),
		createdAt: integer("created_at").notNull(),
		undoneAt: integer("undone_at"),
	},
	(table) => [index("session_change_sets_project_id_idx").on(table.projectId)],
);

export const sessionChangeItems = sqliteTable(
	"session_change_items",
	{
		id: text("id").primaryKey(),
		changeSetId: text("change_set_id")
			.notNull()
			.references(() => sessionChangeSets.id, { onDelete: "cascade" }),
		sessionId: text("session_id").notNull(),
		sessionTitleSnapshot: text("session_title_snapshot"),
		action: text("action").$type<SessionChangeAction>().notNull(),
		reason: text("reason").notNull(),
		reasonCode: text("reason_code"),
		reasonParamsJson: text("reason_params_json"),
		beforeJson: text("before_json").notNull(),
		afterJson: text("after_json").notNull(),
		undoneAt: integer("undone_at"),
	},
	(table) => [
		index("session_change_items_change_set_id_idx").on(table.changeSetId),
		index("session_change_items_session_id_idx").on(table.sessionId),
	],
);

// Host-local, scoped to the company. Replacing the chat or its provider must
// never discard goals, review dates or observations.
export const companyGoals = sqliteTable(
	"company_goals",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id").notNull(),
		title: text("title").notNull(),
		projectId: text("project_id"),
		cadence: text("cadence", {
			enum: ["daily", "weekly", "monthly"],
		}).notNull(),
		status: text("status", { enum: ["active", "paused", "done"] }).notNull(),
		dueAt: integer("due_at"),
		nextCheckAt: integer("next_check_at"),
		history: text("history", { mode: "json" })
			.$type<
				Array<{
					at: number;
					reason:
						| "created"
						| "scheduled"
						| "review"
						| "pause"
						| "resume"
						| "complete"
						| "edit";
					running: number;
					waiting: number;
					unread: number;
					missing: boolean;
					waitingIds?: string[];
					quietIds?: string[];
					repeatedIds?: string[];
					note?: string;
				}>
			>()
			.notNull(),
		createdAt: integer("created_at").notNull(),
		updatedAt: integer("updated_at").notNull(),
	},
	(table) => [
		index("company_goals_due_idx").on(
			table.organizationId,
			table.status,
			table.nextCheckAt,
		),
	],
);
export type CompanyGoalRow = typeof companyGoals.$inferSelect;

// A suggestion is deliberately isolated from the active schedule.
export const coordinatorRuleDrafts = sqliteTable("coordinator_rule_drafts", {
	organizationId: text("organization_id").primaryKey(),
	sessionId: text("session_id").notNull(),
	rules: text("rules").notNull(),
	createdAt: integer("created_at").notNull(),
});

// A host can be restarted or offline. A claimed slot is charged before dispatch.
export const coordinatorSchedules = sqliteTable("coordinator_schedules", {
	organizationId: text("organization_id").primaryKey(),
	sessionId: text("session_id").notNull(),
	enabled: integer("enabled", { mode: "boolean" }).notNull(),
	intervalMinutes: integer("interval_minutes").notNull(),
	startHour: integer("start_hour").notNull(),
	endHour: integer("end_hour").notNull(),
	dailyLimit: integer("daily_limit").notNull(),
	rules: text("rules").notNull(),
	nextAt: integer("next_at"),
	lastAt: integer("last_at"),
	day: text("day").notNull(),
	used: integer("used").notNull(),
	revision: integer("revision").notNull(),
	result: text("result").notNull(),
});

export const coordinatorRequests = sqliteTable(
	"coordinator_requests",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id").notNull(),
		sourceSessionId: text("source_session_id").notNull(),
		title: text("title").notNull(),
		outcome: text("outcome").notNull(),
		status: text("status", {
			enum: ["pending", "accepted", "returned", "completed"],
		}).notNull(),
		goalId: text("goal_id"),
		reply: text("reply"),
		createdAt: integer("created_at").notNull(),
		updatedAt: integer("updated_at").notNull(),
	},
	(table) => [
		index("coordinator_requests_source_idx").on(
			table.organizationId,
			table.sourceSessionId,
		),
		index("coordinator_requests_status_idx").on(
			table.organizationId,
			table.status,
		),
	],
);
export const companyDirectorPlans = sqliteTable(
	"company_director_plans",
	{
		id: text("id").primaryKey(),
		sessionId: text("session_id").notNull(),
		title: text("title").notNull(),
		summary: text("summary").notNull(),
		operationsJson: text("operations_json").notNull(),
		status: text("status")
			.$type<CompanyDirectorPlanStatus>()
			.notNull()
			.default("proposed"),
		changeSetId: text("change_set_id"),
		createdAt: integer("created_at").notNull(),
		updatedAt: integer("updated_at").notNull(),
	},
	(table) => [
		index("company_director_plans_session_id_idx").on(table.sessionId),
	],
);

/** How far a session's journal has been pushed to the cloud, per epoch. */
export const chatSyncState = sqliteTable("chat_sync_state", {
	sessionId: text("session_id").primaryKey(),
	epoch: text().notNull(),
	pushedSeq: integer("pushed_seq").notNull().default(0),
	updatedAt: integer("updated_at").notNull(),
});

export type JournalRow = typeof chatJournal.$inferSelect;
export type SyncStateRow = typeof chatSyncState.$inferSelect;
export type ChatSessionRow = typeof chatSessionsLocal.$inferSelect;
export type SessionProjectRow = typeof sessionProjects.$inferSelect;
export type SessionProjectRulesRow = typeof sessionProjectRules.$inferSelect;
export type SessionChangeSetRow = typeof sessionChangeSets.$inferSelect;
export type SessionChangeItemRow = typeof sessionChangeItems.$inferSelect;
export type CompanyDirectorPlanRow = typeof companyDirectorPlans.$inferSelect;

/** The model, effort and mode the user last picked for each harness. */
export const chatSelections = sqliteTable(
	"chat_selections",
	{
		harness: text().notNull(),
		category: text().notNull(),
		value: text().notNull(),
		updatedAt: integer("updated_at").notNull(),
	},
	(table) => [primaryKey({ columns: [table.harness, table.category] })],
);
