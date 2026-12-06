ALTER TABLE `applicants` ADD `divisions` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `applicants` ADD `years_to_graduation` integer;--> statement-breakpoint
ALTER TABLE `applicants` ADD `industry_preferences` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `applicants` ADD `team_lead_preference` text;--> statement-breakpoint
ALTER TABLE `publications` ADD `advisors` text DEFAULT '[]' NOT NULL;