CREATE TABLE `coordinator_schedules` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`enabled` integer NOT NULL,
	`interval_minutes` integer NOT NULL,
	`start_hour` integer NOT NULL,
	`end_hour` integer NOT NULL,
	`daily_limit` integer NOT NULL,
	`rules` text NOT NULL,
	`next_at` integer,
	`last_at` integer,
	`day` text NOT NULL,
	`used` integer NOT NULL,
	`revision` integer NOT NULL,
	`result` text NOT NULL
);
