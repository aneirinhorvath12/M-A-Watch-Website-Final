CREATE TABLE `publication_drafts` (
	`publication_id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`base_updated_at` integer NOT NULL,
	`details` text NOT NULL,
	`web_body` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`publication_id`) REFERENCES `publications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `publication_revisions` ADD `report_details` text;