CREATE TABLE `company_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`title` text NOT NULL,
	`project_id` text,
	`cadence` text NOT NULL,
	`status` text NOT NULL,
	`due_at` integer,
	`next_check_at` integer,
	`history` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `company_goals_due_idx` ON `company_goals` (`organization_id`,`status`,`next_check_at`);--> statement-breakpoint
CREATE TABLE `coordinator_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`source_session_id` text NOT NULL,
	`title` text NOT NULL,
	`outcome` text NOT NULL,
	`status` text NOT NULL,
	`goal_id` text,
	`reply` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coordinator_requests_source_idx` ON `coordinator_requests` (`organization_id`,`source_session_id`);--> statement-breakpoint
CREATE INDEX `coordinator_requests_status_idx` ON `coordinator_requests` (`organization_id`,`status`);