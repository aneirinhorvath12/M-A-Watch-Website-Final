ALTER TABLE `team_members` ADD `stage` text DEFAULT 'current' NOT NULL;--> statement-breakpoint
ALTER TABLE `team_members` ADD `division` text;--> statement-breakpoint
ALTER TABLE `team_members` ADD `account_id` text REFERENCES admin_users(id);--> statement-breakpoint
ALTER TABLE `team_members` ADD `applicant_id` text;--> statement-breakpoint
ALTER TABLE `team_members` ADD `show_on_map` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `team_members` ADD `consent_at` integer;--> statement-breakpoint
ALTER TABLE `team_members` ADD `consent_by` text REFERENCES admin_users(id);--> statement-breakpoint
ALTER TABLE `team_members` ADD `joined_at` integer;--> statement-breakpoint
ALTER TABLE `team_members` ADD `left_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_team_account` ON `team_members` (`account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_team_applicant` ON `team_members` (`applicant_id`);
--> statement-breakpoint
-- Profiles that existed before the lifecycle were published by an administrator,
-- so they keep their visibility: `active` stays the only switch for them.
UPDATE `team_members` SET `consent_at` = `updated_at` WHERE `consent_at` IS NULL;--> statement-breakpoint
-- The university map shows where analysts and team leads study, not leadership.
UPDATE `team_members` SET `show_on_map` = 0
WHERE lower(trim(`group_name`)) NOT IN ('analysts', 'team leads');--> statement-breakpoint
-- The team that was previously written into the page source. It is loaded once,
-- and only into an empty table, so a database that already manages its team is
-- left exactly as it is.
INSERT INTO `team_members`
	(`id`, `name`, `role`, `group_name`, `linkedin_url`, `display_order`, `division`,
	 `biography`, `active`, `stage`, `show_on_map`, `consent_at`, `created_at`, `updated_at`)
SELECT seed.`id`, seed.`name`, seed.`role`, seed.`group_name`, seed.`linkedin_url`, seed.`display_order`, seed.`division`,
	'', 1, 'current', 0, 1797554000000, 1797554000000, 1797554000000
FROM (
	SELECT '' AS `id`, '' AS `name`, '' AS `role`, '' AS `group_name`, NULL AS `linkedin_url`, 0 AS `display_order`, NULL AS `division` WHERE 0
	UNION ALL VALUES
	('team_founding_aneirin-horvath', 'Aneirin Horvath', 'Co-Founder', 'Founding members', NULL, 0, NULL),
	('team_founding_alp-lester', 'Alp Lester', 'Co-Founder', 'Founding members', NULL, 1, NULL),
	('team_founding_jack-hulford-funnell', 'Jack Hulford-Funnell', 'Co-Founder', 'Founding members', NULL, 2, NULL),
	('team_founding_meriel-horvath', 'Meriel Horvath', 'Co-Founder', 'Founding members', NULL, 3, NULL),
	('team_founding_alina-vyas', 'Alina Vyas', 'Co-Founder', 'Founding members', NULL, 4, NULL),
	('team_founding_arwel-horvath', 'Arwel Horvath', 'Managing Director', 'Managing Director', NULL, 0, NULL),
	('team_founding_shaun-johnson', 'Shaun Johnson', 'Senior Vice President Law', 'Senior Vice Presidents', 'https://www.linkedin.com/in/shaun-johnson-b33100250/', 0, 'law'),
	('team_founding_rishi-samant', 'Rishi Samant', 'Senior Vice President Law', 'Senior Vice Presidents', 'https://www.linkedin.com/in/rishi-samant-b6a293243/', 1, 'law'),
	('team_founding_john-colman', 'John Colman', 'Senior Vice President Finance', 'Senior Vice Presidents', NULL, 2, 'finance'),
	('team_founding_seb-lama', 'Seb Lama', 'Senior Vice President Finance', 'Senior Vice Presidents', NULL, 3, 'finance'),
	('team_founding_jack-wilson', 'Jack Wilson', 'Senior Vice President Markets', 'Senior Vice Presidents', 'https://www.linkedin.com/in/jack-wilson-6aber326/', 4, 'markets'),
	('team_founding_krish-kothari', 'Krish Kothari', 'Senior Vice President Markets', 'Senior Vice Presidents', NULL, 5, 'markets'),
	('team_founding_drasti-vala', 'Drasti Vala', 'Vice President Finance', 'Vice Presidents', 'https://www.linkedin.com/in/drasti-v/', 0, 'finance'),
	('team_founding_samuel-bral', 'Samuel Bral', 'Vice President Finance', 'Vice Presidents', 'https://www.linkedin.com/in/samuel-bral/', 1, 'finance')
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM `team_members`);
