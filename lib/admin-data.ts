import type { AccountRole, AdminStatus } from "@/lib/admin-auth";
import { ensureDatabase } from "@/db/bootstrap";
import { d1LikePattern } from "@/lib/d1-query";
import { database, safeJson } from "@/lib/platform";
import { activeApplicantRetentionSql } from "@/lib/applicant-retention";

type UserAccount = {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  status: AdminStatus;
  invitation_expires_at: number | null;
  last_login_at: number | null;
  created_at: number;
  updated_at: number;
  team_id: string | null;
  team_role: string | null;
  team_stage: "current" | "alumni" | null;
};

export type AccountFilters = { q?: string; role?: string; status?: string };

export async function listUserAccounts(params: AccountFilters) {
  const role = ["member", "admin", "super_user"].find(value => value === params.role) ?? "";
  const status = ["active", "invited", "disabled"].find(value => value === params.status) ?? "";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 254) : "";
  const search = q.toLowerCase();
  const { results } = await database().prepare(
    `SELECT u.id, u.name, u.email, u.role, u.status, u.invitation_expires_at,
            u.last_login_at, u.created_at, u.updated_at,
            t.id AS team_id, t.role AS team_role, t.stage AS team_stage
     FROM admin_users u LEFT JOIN team_members t ON t.account_id = u.id
     ORDER BY CASE u.status WHEN 'active' THEN 0 WHEN 'invited' THEN 1 ELSE 2 END, u.name COLLATE NOCASE`,
  ).all<UserAccount>();

  // Protect the last active Super User across the entire directory, even during a search.
  const activeSupers = results.filter(user => user.role === "super_user" && user.status === "active").length;
  const users = results.filter(user =>
    (!role || user.role === role) && (!status || user.status === status) &&
    (!search || [user.name, user.email, user.team_role, user.team_stage].some(value => value?.toLowerCase().includes(search)))
  );
  return { users, activeSupers, total: results.length, filters: { q, role, status } };
}

export const APPLICANT_STATUSES = [
  "new",
  "reviewing",
  "interview",
  "offered",
  "accepted",
  "rejected",
  "withdrawn",
] as const;

export const PUBLICATION_STATUSES = [
  "uploaded",
  "parsing",
  "draft",
  "review",
  "scheduled",
  "published",
  "archived",
  "parse_failed",
] as const;

export type ApplicantStatus = (typeof APPLICANT_STATUSES)[number];
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export function formatAdminDate(value: number | null | undefined, withTime = false): string {
  if (!value) return "Not yet";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" } : {}),
  }).format(new Date(value));
}

export function titleCaseStatus(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export type PublicationAdminRow = {
  id: string;
  type: "strategic" | "legal" | "markets";
  title: string;
  slug: string;
  summary: string;
  publication_date: number;
  status: PublicationStatus;
  scheduled_at: number | null;
  authors: string;
  contributors: string;
  chapter: string | null;
  industry: string | null;
  advisors: string;
  cover_image_key: string | null;
  source_pdf_key: string | null;
  web_body: string;
  parser_version: string | null;
  parse_warnings: string;
  parse_error: string | null;
  structured_metadata: string;
  featured: number;
  created_at: number;
  updated_at: number;
  edit_version: number;
  published_at: number | null;
  updated_by_name?: string | null;
  published_by_name?: string | null;
};

export async function getPublicationAdmin(id: string): Promise<PublicationAdminRow | null> {
  await ensureDatabase();
  return database()
    .prepare(
      `SELECT p.*, editor.name AS updated_by_name, publisher.name AS published_by_name
       FROM publications p
       LEFT JOIN admin_users editor ON editor.id = p.updated_by
       LEFT JOIN admin_users publisher ON publisher.id = p.published_by
       WHERE p.id = ? LIMIT 1`,
    )
    .bind(id)
    .first<PublicationAdminRow>();
}

export type ApplicantAdminRow = {
  id: string;
  name: string;
  university: string;
  email: string;
  division: "law" | "finance" | "markets";
  /** JSON array of every division applied to; "[]" on records before multi-division intake. */
  divisions: string;
  years_to_graduation: number | null;
  /** Finance applicants: JSON array of industry slugs in preference order. */
  industry_preferences: string;
  team_lead_preference: string | null;
  status: ApplicantStatus;
  cv_filename: string;
  cv_size: number;
  privacy_acknowledged_at: number;
  privacy_policy_version: string;
  source: string | null;
  campaign: string | null;
  submitted_at: number;
  retention_expires_at: number | null;
  deletion_requested_at: number | null;
  deletion_requested_by: string | null;
  updated_at: number;
  duplicate_count: number;
};

export async function getApplicantAdmin(
  id: string,
  now = Date.now(),
): Promise<ApplicantAdminRow | null> {
  await ensureDatabase();
  return database()
    .prepare(
      `SELECT a.*,
        (SELECT COUNT(*) FROM applicants duplicate
         WHERE duplicate.email = a.email
           AND ${activeApplicantRetentionSql("duplicate")}) AS duplicate_count
       FROM applicants a
       WHERE a.id = ? AND ${activeApplicantRetentionSql("a")} LIMIT 1`,
    )
    .bind(now, id, now)
    .first<ApplicantAdminRow>();
}

export type ApplicantListFilters = {
  q?: string;
  status?: string;
  division?: string;
  from?: string;
  to?: string;
  sort?: string;
  ids?: string[];
  limit?: number;
  offset?: number;
  includeDeletionPending?: boolean;
};

export async function listApplicants(filters: ApplicantListFilters): Promise<ApplicantAdminRow[]> {
  await ensureDatabase();
  const now = Date.now();
  const conditions: string[] = filters.includeDeletionPending
    ? [activeApplicantRetentionSql("a")]
    : ["a.deletion_requested_at IS NULL", activeApplicantRetentionSql("a")];
  const bindings: unknown[] = [now];

  const q = filters.q?.trim().slice(0, 160);
  if (q) {
    conditions.push("(a.name LIKE ? ESCAPE '\\' OR a.university LIKE ? ESCAPE '\\' OR a.email LIKE ? ESCAPE '\\')");
    const like = d1LikePattern(q);
    bindings.push(like, like, like);
  }
  if (filters.status && APPLICANT_STATUSES.includes(filters.status as ApplicantStatus)) {
    conditions.push("a.status = ?");
    bindings.push(filters.status);
  }
  if (filters.division && ["law", "finance", "markets"].includes(filters.division)) {
    // Matches any division applied to; older records only have `division`.
    conditions.push(
      "(a.division = ? OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.divisions) THEN a.divisions ELSE '[]' END) WHERE json_each.value = ?))",
    );
    bindings.push(filters.division, filters.division);
  }
  if (filters.from) {
    const from = Date.parse(`${filters.from}T00:00:00.000Z`);
    if (Number.isFinite(from)) {
      conditions.push("a.submitted_at >= ?");
      bindings.push(from);
    }
  }
  if (filters.to) {
    const to = Date.parse(`${filters.to}T23:59:59.999Z`);
    if (Number.isFinite(to)) {
      conditions.push("a.submitted_at <= ?");
      bindings.push(to);
    }
  }
  if (filters.ids?.length) {
    // One parameter keeps a 100-person selection inside D1's binding limit.
    conditions.push("a.id IN (SELECT value FROM json_each(?))");
    bindings.push(JSON.stringify(filters.ids));
  }

  const sorts: Record<string, string> = {
    oldest: "a.submitted_at ASC",
    name: "a.name COLLATE NOCASE ASC",
    university: "a.university COLLATE NOCASE ASC",
    status: "a.status ASC, a.submitted_at DESC",
    newest: "a.submitted_at DESC",
  };
  // Only an own key may reach SQL; inherited names such as "constructor" must not.
  const sort = filters.sort && Object.hasOwn(sorts, filters.sort) ? sorts[filters.sort] : sorts.newest;
  const limit = Math.min(10_001, Math.max(1, Math.floor(filters.limit ?? 100)));
  const offset = Number.isSafeInteger(filters.offset) ? Math.max(0, filters.offset!) : 0;
  const sql = `SELECT a.*,
      (SELECT COUNT(*) FROM applicants duplicate
       WHERE duplicate.email = a.email
         AND ${activeApplicantRetentionSql("duplicate")}) AS duplicate_count
    FROM applicants a
    ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
    ORDER BY ${sort}, a.id ASC LIMIT ${limit} OFFSET ${offset}`;
  const statement = database().prepare(sql);
  const result = await statement.bind(now, ...bindings).all<ApplicantAdminRow>();
  return result.results;
}

export function parseJsonList(value: string): string[] {
  return safeJson<string[]>(value, []);
}
