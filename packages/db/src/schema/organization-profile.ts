import type {
	FeaturedPlugin,
	OrganizationAutomationTemplate,
	OrganizationProfileTab,
	OrganizationProfileThemes,
} from "@superset/shared/organization-profile";
import { sql } from "drizzle-orm";
import {
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

export const organizationProfiles = pgTable(
	"organization_profiles",
	{
		organizationId: uuid("organization_id")
			.primaryKey()
			.references(() => organizations.id, { onDelete: "cascade" }),
		artifactDomain: text("artifact_domain"),
		themes: jsonb("themes")
			.$type<OrganizationProfileThemes>()
			.notNull()
			.default({}),
		tabs: jsonb("tabs").$type<OrganizationProfileTab[]>().notNull().default([]),
		featuredPlugins: jsonb("featured_plugins")
			.$type<FeaturedPlugin[]>()
			.notNull()
			.default([]),
		automationTemplates: jsonb("automation_templates")
			.$type<OrganizationAutomationTemplate[]>()
			.notNull()
			.default([]),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
		updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
	},
	(table) => [
		uniqueIndex("organization_profiles_artifact_domain_unique")
			.on(table.artifactDomain)
			.where(sql`${table.artifactDomain} IS NOT NULL`),
	],
);

export type InsertOrganizationProfile =
	typeof organizationProfiles.$inferInsert;
export type SelectOrganizationProfile =
	typeof organizationProfiles.$inferSelect;
