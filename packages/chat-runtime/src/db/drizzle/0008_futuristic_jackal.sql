CREATE TABLE `session_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`path` text NOT NULL,
	`repository_paths` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `session_projects_path_idx` ON `session_projects` (`path`);--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `project_id` text;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `repository_paths` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE INDEX `chat_sessions_local_project_id_idx` ON `chat_sessions_local` (`project_id`);