import { env } from "cloudflare:workers";
import {
  hasExpectedSchema,
  type SchemaDefinition,
} from "@/lib/schema-readiness";
import {
  APPLICANT_RETENTION_DAYS,
  CURRENT_APPLICATION_PRIVACY_VERSION,
} from "@/lib/data-policy";

let readinessPromise: Promise<void> | null = null;

export async function ensureDatabase(): Promise<void> {
  if (!env.DB) throw new Error("Database binding is unavailable");
  readinessPromise ??= verifyMigratedSchemaAndSeed();
  try {
    await readinessPromise;
  } catch (error) {
    // A transient D1 failure must not poison every later request handled by the
    // same isolate. The next request gets one fresh readiness attempt.
    readinessPromise = null;
    throw error;
  }
}

export async function verifyDatabaseSchema(db: D1Database): Promise<boolean> {
  const schema = await db
    .prepare(
      `SELECT name, sql,
         (EXISTS (SELECT 1 FROM application_settings WHERE id = 1)
          AND EXISTS (SELECT 1 FROM maintenance_state WHERE id = 1)) AS seeded
       FROM sqlite_schema
       WHERE type IN ('table', 'trigger')
         AND name IN (
           'admin_users', 'publications', 'publication_revisions', 'publication_drafts', 'applicants',
           'applicant_notes', 'applicant_status_history',
           'team_members', 'content_entries', 'rate_limits',
           'application_settings', 'audit_log', 'background_jobs',
           'analytics_daily', 'maintenance_state', 'publications_edit_version'
         )`,
    )
    .all<SchemaDefinition & { seeded: number }>();

  if (!hasExpectedSchema(schema.results)) {
    throw new Error(
      "Database schema is not ready. Apply all checked-in Drizzle migrations before serving requests.",
    );
  }

  return schema.results[0]?.seeded === 1;
}

async function verifyMigratedSchemaAndSeed(): Promise<void> {
  const db = env.DB;
  if (await verifyDatabaseSchema(db)) return;

  await db
    .prepare(
      `INSERT OR IGNORE INTO application_settings
       (id, open, introduction, closed_message, notification_recipients,
        privacy_policy_version, retention_days, updated_at)
       VALUES (1, 0, ?, ?, '[]', ?, ?, ?)`,
    )
    .bind(
      "Join students from several universities who research and write about mergers and acquisitions. You will learn how deals work and contribute to the reports we publish.",
      "Applications are currently closed. Please follow our channels for the next recruitment window.",
      CURRENT_APPLICATION_PRIVACY_VERSION,
      APPLICANT_RETENTION_DAYS,
      Date.now(),
    )
    .run();

  await db
    .prepare(
      `INSERT OR IGNORE INTO maintenance_state
       (id, last_completed_at, updated_at) VALUES (1, NULL, ?)`,
    )
    .bind(Date.now())
    .run();
}

export function resetDatabaseBootstrapForTests() {
  readinessPromise = null;
}
