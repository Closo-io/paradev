ALTER TYPE "auth"."task_tracker" ADD VALUE 'openproject';--> statement-breakpoint
CREATE TABLE "organization_openproject_configs" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"base_url" text NOT NULL,
	"encrypted_api_token" text,
	"auth_type" text DEFAULT 'api_key' NOT NULL,
	"require_task_link" boolean DEFAULT false NOT NULL,
	"pr_title_template" text,
	"require_task_comment" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by_user_id" uuid
);
--> statement-breakpoint
ALTER TABLE "organization_openproject_configs" ADD CONSTRAINT "organization_openproject_configs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "auth"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_openproject_configs" ADD CONSTRAINT "organization_openproject_configs_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;