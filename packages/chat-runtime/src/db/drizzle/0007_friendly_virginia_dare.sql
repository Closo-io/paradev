ALTER TABLE `chat_sessions_local` ADD `parent_session_id` text;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `relation_type` text DEFAULT 'root' NOT NULL;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `source` text DEFAULT 'paradev' NOT NULL;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `source_session_id` text;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `source_agent_id` text;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `source_path` text;--> statement-breakpoint
ALTER TABLE `chat_sessions_local` ADD `content_hash` text;--> statement-breakpoint
CREATE INDEX `chat_sessions_local_parent_id_idx` ON `chat_sessions_local` (`parent_session_id`);--> statement-breakpoint
CREATE INDEX `chat_sessions_local_import_batch_id_idx` ON `chat_sessions_local` (`import_batch_id`);