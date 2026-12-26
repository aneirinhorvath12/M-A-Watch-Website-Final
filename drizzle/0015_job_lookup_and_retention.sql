-- Expression indexes: drizzle-kit quotes these expressions as column names, so
-- they are written by hand. They must match lib/job-payload.ts exactly.
CREATE INDEX `idx_jobs_publication` ON `background_jobs` (CASE WHEN json_valid(payload) THEN json_extract(payload, '$.publicationId') END, `created_at`);--> statement-breakpoint
CREATE INDEX `idx_jobs_applicant` ON `background_jobs` (CASE WHEN json_valid(payload) THEN COALESCE(json_extract(payload, '$.applicationId'), json_extract(payload, '$.data.applicationId')) END, `created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_created` ON `audit_log` (`created_at`);--> statement-breakpoint
-- Published versions are kept indefinitely. A report withdrawn before this
-- release may have its published article only in an ordinary save, so rename the
-- save that was current at each publication before saves can ever be trimmed.
UPDATE `publication_revisions` SET `note` = 'Published version'
WHERE `note` = 'Editorial save' AND `id` IN (
  SELECT (
    SELECT saved.`id` FROM `publication_revisions` AS saved
    WHERE saved.`publication_id` = audit.`entity_id` AND saved.`created_at` <= audit.`created_at`
    ORDER BY saved.`revision_number` DESC LIMIT 1
  )
  FROM `audit_log` AS audit
  WHERE audit.`entity_type` = 'publication'
    AND audit.`action` IN ('publication.publish', 'publication.scheduled_publish')
);--> statement-breakpoint
CREATE INDEX `idx_publication_revisions_autosave` ON `publication_revisions` (`publication_id`,`revision_number`) WHERE note = 'Editorial save';