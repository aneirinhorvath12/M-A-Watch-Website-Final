const REQUIRED_TABLES = new Set([
  "admin_users",
  "publications",
  "publication_revisions",
  "publication_drafts",
  "applicants",
  "applicant_notes",
  "applicant_status_history",
  "team_members",
  "content_entries",
  "rate_limits",
  "application_settings",
  "audit_log",
  "background_jobs",
  "analytics_daily",
  "maintenance_state",
]);

export type SchemaDefinition = { name: string; sql: string | null };

export function hasExpectedSchema(definitions: readonly SchemaDefinition[]): boolean {
  const rows = new Map(definitions.map((row) => [row.name, row.sql ?? ""]));
  const hasRequiredTables = [...REQUIRED_TABLES].every((name) => rows.has(name));
  const hasSubmissionIdempotency = /\bsubmission_key\b/i.test(
    rows.get("applicants") ?? "",
  );
  const hasApplicantRetention =
    /\bretention_expires_at\b/i.test(rows.get("applicants") ?? "") &&
    /\bdeletion_requested_at\b/i.test(rows.get("applicants") ?? "");
  const applicationsDefaultClosed = /\bopen\b[^,]*DEFAULT\s+(?:false|0)\b/i.test(
    rows.get("application_settings") ?? "",
  );
  const hasRetentionPolicy = /\bretention_days\b/i.test(
    rows.get("application_settings") ?? "",
  );
  const hasAggregateAnalytics =
    /\bdimension_name\b/i.test(rows.get("analytics_daily") ?? "") &&
    /\bdimension_value\b/i.test(rows.get("analytics_daily") ?? "") &&
    /PRIMARY\s+KEY\s*\([^)]*\bday\b[^)]*\bevent\b[^)]*\bdimension_name\b[^)]*\bdimension_value\b/i.test(
      rows.get("analytics_daily") ?? "",
    );
  const hasFencedJobClaims = /\bclaim_token\b/i.test(
    rows.get("background_jobs") ?? "",
  );
  const hasMaintenanceHeartbeat = /\blast_completed_at\b/i.test(
    rows.get("maintenance_state") ?? "",
  );
  const hasPublicationIndustry = /\bindustry\b/i.test(
    rows.get("publications") ?? "",
  );
  const hasPublicationAdvisors = /\badvisors\b/i.test(
    rows.get("publications") ?? "",
  );
  const hasApplicantPreferences =
    /\bdivisions\b/i.test(rows.get("applicants") ?? "") &&
    /\bindustry_preferences\b/i.test(rows.get("applicants") ?? "");
  const hasTeamUniversity =
    /\buniversity\b/i.test(rows.get("team_members") ?? "") &&
    /\buniversity_latitude\b/i.test(rows.get("team_members") ?? "") &&
    /\buniversity_longitude\b/i.test(rows.get("team_members") ?? "");
  const hasTeamLifecycle =
    /\bstage\b/i.test(rows.get("team_members") ?? "") &&
    /\bconsent_at\b/i.test(rows.get("team_members") ?? "") &&
    /\baccount_id\b/i.test(rows.get("team_members") ?? "") &&
    /\bshow_on_map\b/i.test(rows.get("team_members") ?? "");
  return (
    hasRequiredTables &&
    /\bedit_version\b/i.test(rows.get("publications") ?? "") &&
    /AFTER\s+UPDATE\s+ON\s+publications\b/i.test(rows.get("publications_edit_version") ?? "") &&
    /\breport_details\b/i.test(rows.get("publication_revisions") ?? "") &&
    /\bbase_updated_at\b/i.test(rows.get("publication_drafts") ?? "") &&
    hasTeamLifecycle &&
    hasSubmissionIdempotency &&
    hasApplicantRetention &&
    applicationsDefaultClosed &&
    hasRetentionPolicy &&
    hasAggregateAnalytics &&
    hasFencedJobClaims &&
    hasMaintenanceHeartbeat &&
    hasPublicationIndustry &&
    hasPublicationAdvisors &&
    /\bcontributors\b/i.test(rows.get("publications") ?? "") &&
    hasApplicantPreferences &&
    hasTeamUniversity
  );
}
