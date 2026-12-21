import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const adminUsers = sqliteTable(
  "admin_users",
  {
    id: text("id").primaryKey(),
    externalUserId: text("external_user_id"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    role: text("role", { enum: ["admin", "super_user", "member"] })
      .notNull()
      .default("admin"),
    status: text("status", { enum: ["invited", "active", "disabled"] })
      .notNull()
      .default("invited"),
    invitationTokenHash: text("invitation_token_hash"),
    invitationExpiresAt: integer("invitation_expires_at"),
    lastLoginAt: integer("last_login_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_admin_users_email").on(table.email),
    uniqueIndex("idx_admin_users_external_id").on(table.externalUserId),
    index("idx_admin_users_status_role").on(table.status, table.role),
  ],
);

export const publications = sqliteTable(
  "publications",
  {
    id: text("id").primaryKey(),
    type: text("type", { enum: ["strategic", "legal", "markets"] }).notNull(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    summary: text("summary").notNull().default(""),
    publicationDate: integer("publication_date").notNull(),
    status: text("status", {
      enum: [
        "uploaded",
        "parsing",
        "draft",
        "review",
        "scheduled",
        "published",
        "archived",
        "parse_failed",
      ],
    })
      .notNull()
      .default("uploaded"),
    scheduledAt: integer("scheduled_at"),
    authors: text("authors").notNull().default("[]"),
    contributors: text("contributors").notNull().default("[]"),
    chapter: text("chapter"),
    coverImageKey: text("cover_image_key"),
    sourcePdfKey: text("source_pdf_key"),
    editVersion: integer("edit_version").notNull().default(0),
    webBody: text("web_body").notNull().default("[]"),
    parserVersion: text("parser_version"),
    parseWarnings: text("parse_warnings").notNull().default("[]"),
    parseError: text("parse_error"),
    structuredMetadata: text("structured_metadata").notNull().default("{}"),
    // Editorially assigned Industry Watch slug (lib/publications/industries.ts).
    // Kept out of structured_metadata so parser output never overwrites it.
    industry: text("industry"),
    // Editorially assigned advising firms (JSON array of names) for the
    // reports Advisor filter; also kept out of parser-owned metadata.
    advisors: text("advisors").notNull().default("[]"),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    searchText: text("search_text").notNull().default(""),
    createdBy: text("created_by").references(() => adminUsers.id),
    updatedBy: text("updated_by").references(() => adminUsers.id),
    publishedBy: text("published_by").references(() => adminUsers.id),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    publishedAt: integer("published_at"),
  },
  (table) => [
    uniqueIndex("idx_publications_slug").on(table.slug),
    index("idx_publications_public_listing").on(
      table.status,
      table.type,
      table.publicationDate,
    ),
    index("idx_publications_scheduled").on(table.status, table.scheduledAt),
  ],
);

// One shared, private working copy. The public row stays untouched until publish.
export const publicationDrafts = sqliteTable("publication_drafts", {
  publicationId: text("publication_id").primaryKey().references(() => publications.id, { onDelete: "cascade" }),
  version: text("version").notNull(),
  baseUpdatedAt: integer("base_updated_at").notNull(),
  details: text("details").notNull(),
  webBody: text("web_body").notNull(),
  updatedBy: text("updated_by").notNull().references(() => adminUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const publicationRevisions = sqliteTable(
  "publication_revisions",
  {
    id: text("id").primaryKey(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id),
    revisionNumber: integer("revision_number").notNull(),
    reportDetails: text("report_details"),
    sourcePdfKey: text("source_pdf_key"),
    webBody: text("web_body").notNull(),
    parseWarnings: text("parse_warnings").notNull().default("[]"),
    note: text("note"),
    createdBy: text("created_by").references(() => adminUsers.id),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_publication_revision_number").on(
      table.publicationId,
      table.revisionNumber,
    ),
    // Lets the retention clean-up rank autosaves without reading article bodies.
    index("idx_publication_revisions_autosave")
      .on(table.publicationId, table.revisionNumber)
      .where(sql`note = 'Editorial save'`),
  ],
);

export const applicants = sqliteTable(
  "applicants",
  {
    id: text("id").primaryKey(),
    submissionKey: text("submission_key").notNull(),
    name: text("name").notNull(),
    university: text("university").notNull(),
    email: text("email").notNull(),
    // Primary division (first selected), kept for existing filters and
    // indexes; `divisions` holds every division applied to (JSON array).
    division: text("division", { enum: ["law", "finance", "markets"] }).notNull(),
    divisions: text("divisions").notNull().default("[]"),
    // 0 = final year, 1 = penultimate year, then 2 or 3 years to go.
    yearsToGraduation: integer("years_to_graduation"),
    // Finance applicants only: industry slugs in preference order (JSON array).
    industryPreferences: text("industry_preferences").notNull().default("[]"),
    teamLeadPreference: text("team_lead_preference"),
    cvKey: text("cv_key").notNull(),
    cvFilename: text("cv_filename").notNull(),
    cvSize: integer("cv_size").notNull(),
    status: text("status", {
      enum: [
        "new",
        "reviewing",
        "interview",
        "offered",
        "accepted",
        "rejected",
        "withdrawn",
      ],
    })
      .notNull()
      .default("new"),
    privacyAcknowledgedAt: integer("privacy_acknowledged_at").notNull(),
    privacyPolicyVersion: text("privacy_policy_version").notNull(),
    source: text("source"),
    campaign: text("campaign"),
    submittedAt: integer("submitted_at").notNull(),
    retentionExpiresAt: integer("retention_expires_at"),
    deletionRequestedAt: integer("deletion_requested_at"),
    deletionRequestedBy: text("deletion_requested_by").references(
      () => adminUsers.id,
    ),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_applicants_submission_key").on(table.submissionKey),
    index("idx_applicants_email").on(table.email),
    index("idx_applicants_pipeline").on(
      table.status,
      table.division,
      table.submittedAt,
    ),
    index("idx_applicants_retention").on(
      table.retentionExpiresAt,
      table.deletionRequestedAt,
    ),
  ],
);

export const rateLimits = sqliteTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    windowStartedAt: integer("window_started_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [index("idx_rate_limits_expiry").on(table.expiresAt)],
);

export const applicantNotes = sqliteTable(
  "applicant_notes",
  {
    id: text("id").primaryKey(),
    applicantId: text("applicant_id")
      .notNull()
      .references(() => applicants.id),
    body: text("body").notNull(),
    createdBy: text("created_by").references(() => adminUsers.id),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_applicant_notes_applicant").on(table.applicantId)],
);

export const applicantStatusHistory = sqliteTable(
  "applicant_status_history",
  {
    id: text("id").primaryKey(),
    applicantId: text("applicant_id")
      .notNull()
      .references(() => applicants.id),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    changedBy: text("changed_by").references(() => adminUsers.id),
    changedAt: integer("changed_at").notNull(),
  },
  (table) => [index("idx_applicant_history_applicant").on(table.applicantId)],
);

export const teamMembers = sqliteTable(
  "team_members",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    role: text("role").notNull(),
    groupName: text("group_name").notNull(),
    photoKey: text("photo_key"),
    photoAlt: text("photo_alt"),
    biography: text("biography").notNull().default(""),
    linkedInUrl: text("linkedin_url"),
    // Where the member studies. The homepage map shows one dot per university;
    // coordinates are only stored when lib/universities.ts cannot place it.
    university: text("university"),
    universityLatitude: real("university_latitude"),
    universityLongitude: real("university_longitude"),
    displayOrder: integer("display_order").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    // Lifecycle. A profile is public only when it is active AND consent is
    // recorded; `stage` then decides between the team and the alumni list.
    stage: text("stage", { enum: ["current", "alumni"] }).notNull().default("current"),
    division: text("division", { enum: ["law", "finance", "markets"] }),
    // The member's own sign-in, which lets them edit this profile.
    accountId: text("account_id").references(() => adminUsers.id),
    // Where the profile came from. Deliberately not a foreign key: applicant
    // records are deleted under the retention policy and the profile stays.
    applicantId: text("applicant_id"),
    // Leadership and alumni are on the Team page but not the university map.
    showOnMap: integer("show_on_map", { mode: "boolean" }).notNull().default(true),
    consentAt: integer("consent_at"),
    consentBy: text("consent_by").references(() => adminUsers.id),
    joinedAt: integer("joined_at"),
    leftAt: integer("left_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_team_public_order").on(table.active, table.groupName, table.displayOrder),
    uniqueIndex("idx_team_account").on(table.accountId),
    uniqueIndex("idx_team_applicant").on(table.applicantId),
  ],
);

export const contentEntries = sqliteTable(
  "content_entries",
  {
    key: text("key").primaryKey(),
    draftValue: text("draft_value").notNull().default("{}"),
    publishedValue: text("published_value").notNull().default("{}"),
    updatedBy: text("updated_by").references(() => adminUsers.id),
    updatedAt: integer("updated_at").notNull(),
    publishedAt: integer("published_at"),
  },
);

export const applicationSettings = sqliteTable("application_settings", {
  id: integer("id").primaryKey().default(1),
  open: integer("open", { mode: "boolean" }).notNull().default(false),
  introduction: text("introduction").notNull().default(""),
  closedMessage: text("closed_message").notNull().default(""),
  notificationRecipients: text("notification_recipients").notNull().default("[]"),
  privacyPolicyVersion: text("privacy_policy_version").notNull().default("2026-08-04"),
  retentionDays: integer("retention_days"),
  updatedBy: text("updated_by").references(() => adminUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id").references(() => adminUsers.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    metadata: text("metadata").notNull().default("{}"),
    ipHash: text("ip_hash"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_audit_entity").on(table.entityType, table.entityId, table.createdAt),
    index("idx_audit_actor").on(table.actorId, table.createdAt),
    index("idx_audit_created").on(table.createdAt),
  ],
);

export const backgroundJobs = sqliteTable(
  "background_jobs",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    status: text("status", { enum: ["queued", "held", "running", "succeeded", "failed"] })
      .notNull()
      .default("queued"),
    payload: text("payload").notNull().default("{}"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    claimToken: text("claim_token"),
    runAfter: integer("run_after").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_jobs_queue").on(table.status, table.runAfter),
    // SQLite uses these only for the exact expressions in lib/job-payload.ts.
    index("idx_jobs_publication").on(
      sql`CASE WHEN json_valid(payload) THEN json_extract(payload, '$.publicationId') END`,
      table.createdAt,
    ),
    index("idx_jobs_applicant").on(
      sql`CASE WHEN json_valid(payload) THEN COALESCE(json_extract(payload, '$.applicationId'), json_extract(payload, '$.data.applicationId')) END`,
      table.createdAt,
    ),
  ],
);

export const analyticsDaily = sqliteTable(
  "analytics_daily",
  {
    day: text("day").notNull(),
    event: text("event").notNull(),
    dimensionName: text("dimension_name").notNull(),
    dimensionValue: text("dimension_value").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      name: "analytics_daily_pk",
      columns: [
        table.day,
        table.event,
        table.dimensionName,
        table.dimensionValue,
      ],
    }),
    index("idx_analytics_daily_event_day").on(table.event, table.day),
  ],
);

/** Coarse operational heartbeat only; contains no applicant or user data. */
export const maintenanceState = sqliteTable("maintenance_state", {
  id: integer("id").primaryKey().default(1),
  lastCompletedAt: integer("last_completed_at"),
  updatedAt: integer("updated_at").notNull(),
});
