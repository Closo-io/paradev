CREATE TABLE "auth"."credential_profile_organizations" (
	"profile_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "credential_profile_organizations_profile_id_organization_id_pk" PRIMARY KEY("profile_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "auth"."credential_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"harness" text NOT NULL,
	"kind" text NOT NULL,
	"encrypted_secret" text,
	"secret_hint" text,
	"base_url" text,
	"default_model" text,
	"scope" text DEFAULT 'personal' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth"."organization_harness_bindings" (
	"organization_id" uuid NOT NULL,
	"harness" text NOT NULL,
	"credential_profile_id" uuid NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "organization_harness_bindings_organization_id_harness_pk" PRIMARY KEY("organization_id","harness")
);
--> statement-breakpoint
ALTER TABLE "auth"."credential_profile_organizations" ADD CONSTRAINT "credential_profile_organizations_profile_id_credential_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "auth"."credential_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."credential_profile_organizations" ADD CONSTRAINT "credential_profile_organizations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "auth"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."credential_profiles" ADD CONSTRAINT "credential_profiles_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."organization_harness_bindings" ADD CONSTRAINT "organization_harness_bindings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "auth"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."organization_harness_bindings" ADD CONSTRAINT "organization_harness_bindings_credential_profile_id_credential_profiles_id_fk" FOREIGN KEY ("credential_profile_id") REFERENCES "auth"."credential_profiles"("id") ON DELETE cascade ON UPDATE no action;