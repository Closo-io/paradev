CREATE TABLE `coordinator_rule_drafts` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`rules` text NOT NULL,
	`created_at` integer NOT NULL
);
