CREATE TABLE `session_change_items` (
	`id` text PRIMARY KEY NOT NULL,
	`change_set_id` text NOT NULL,
	`session_id` text NOT NULL,
	`session_title_snapshot` text,
	`action` text NOT NULL,
	`reason` text NOT NULL,
	`before_json` text NOT NULL,
	`after_json` text NOT NULL,
	`undone_at` integer,
	FOREIGN KEY (`change_set_id`) REFERENCES `session_change_sets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `session_change_items_change_set_id_idx` ON `session_change_items` (`change_set_id`);--> statement-breakpoint
CREATE INDEX `session_change_items_session_id_idx` ON `session_change_items` (`session_id`);--> statement-breakpoint
CREATE TABLE `session_change_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`actor` text NOT NULL,
	`summary` text NOT NULL,
	`created_at` integer NOT NULL,
	`undone_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `session_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `session_change_sets_project_id_idx` ON `session_change_sets` (`project_id`);--> statement-breakpoint
CREATE TABLE `session_project_rules` (
	`project_id` text PRIMARY KEY NOT NULL,
	`business_prefix` text DEFAULT '' NOT NULL,
	`map_markdown` text DEFAULT '' NOT NULL,
	`custom_instructions` text DEFAULT '' NOT NULL,
	`auto_fix_mode` text DEFAULT 'auto_safe' NOT NULL,
	`audit_interval_minutes` integer DEFAULT 60 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `session_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
