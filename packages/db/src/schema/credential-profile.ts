import {
	boolean,
	primaryKey,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";
import { authSchema, organizations, users } from "./auth";

export const credentialProfileScopes = ["personal", "shared"] as const;
export type CredentialProfileScope = (typeof credentialProfileScopes)[number];

export const credentialProfileKinds = [
	"api_key",
	"oauth_account",
	"custom_endpoint",
] as const;
export type CredentialProfileKind = (typeof credentialProfileKinds)[number];

export const credentialProfiles = authSchema.table("credential_profiles", {
	id: uuid("id").primaryKey().defaultRandom(),
	ownerUserId: uuid("owner_user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	name: text("name").notNull(),
	harness: text("harness").notNull(),
	kind: text("kind").$type<CredentialProfileKind>().notNull(),
	encryptedSecret: text("encrypted_secret"),
	secretHint: text("secret_hint"),
	baseUrl: text("base_url"),
	defaultModel: text("default_model"),
	scope: text("scope")
		.$type<CredentialProfileScope>()
		.notNull()
		.default("personal"),
	isDefault: boolean("is_default").notNull().default(false),
	createdAt: timestamp("created_at").defaultNow().notNull(),
	updatedAt: timestamp("updated_at")
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull(),
});

export const credentialProfileOrganizations = authSchema.table(
	"credential_profile_organizations",
	{
		profileId: uuid("profile_id")
			.notNull()
			.references(() => credentialProfiles.id, { onDelete: "cascade" }),
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [primaryKey({ columns: [table.profileId, table.organizationId] })],
);

export const organizationHarnessBindings = authSchema.table(
	"organization_harness_bindings",
	{
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		harness: text("harness").notNull(),
		credentialProfileId: uuid("credential_profile_id")
			.notNull()
			.references(() => credentialProfiles.id, { onDelete: "cascade" }),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(table) => [primaryKey({ columns: [table.organizationId, table.harness] })],
);

export type InsertCredentialProfile = typeof credentialProfiles.$inferInsert;
export type SelectCredentialProfile = typeof credentialProfiles.$inferSelect;
