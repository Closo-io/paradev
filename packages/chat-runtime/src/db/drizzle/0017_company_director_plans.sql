CREATE TABLE `company_director_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`operations_json` text NOT NULL,
	`status` text DEFAULT 'proposed' NOT NULL,
	`change_set_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `company_director_plans_session_id_idx` ON `company_director_plans` (`session_id`);