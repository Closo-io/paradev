import type { OpenProjectAuthType } from "@superset/shared/open-project";
import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

export const organizationOpenProjectConfigs = pgTable(
	"organization_openproject_configs",
	{
		organizationId: uuid("organization_id")
			.primaryKey()
			.references(() => organizations.id, { onDelete: "cascade" }),
		baseUrl: text("base_url").notNull(),
		encryptedApiToken: text("encrypted_api_token"),
		authType: text("auth_type")
			.$type<OpenProjectAuthType>()
			.notNull()
			.default("api_key"),
		requireTaskLink: boolean("require_task_link").notNull().default(false),
		prTitleTemplate: text("pr_title_template"),
		requireTaskComment: boolean("require_task_comment")
			.notNull()
			.default(false),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
		updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
	},
);

export type InsertOrganizationOpenProjectConfig =
	typeof organizationOpenProjectConfigs.$inferInsert;
export type SelectOrganizationOpenProjectConfig =
	typeof organizationOpenProjectConfigs.$inferSelect;
