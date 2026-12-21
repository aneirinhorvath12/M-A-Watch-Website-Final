import { cache } from "react";
import { ensureDatabase } from "@/db/bootstrap";
import { database, safeJson } from "@/lib/platform";
import { normaliseTeamPhotoPath } from "@/lib/team-media";
import { currentRecruitmentIntakeReadiness } from "@/lib/recruitment-runtime";
import { CURRENT_APPLICATION_PRIVACY_VERSION } from "@/lib/data-policy";
import {
  coerceManagedContent,
  defaultForKey,
  type BasicPageContent,
  type HomepageEditorialContent,
  type InfoPageContent,
  type ManagedContentKey,
  type ManagedContentValue,
  type SiteContactContent,
} from "@/lib/site-content";

export type PublicTeamMember = {
  id: string;
  name: string;
  role: string;
  groupName: string;
  biography: string;
  photoKey?: string;
  photoAlt?: string;
  linkedInUrl?: string;
  university?: string;
  universityLatitude?: number;
  universityLongitude?: number;
  displayOrder: number;
  stage: "current" | "alumni";
  joinedAt?: number;
  leftAt?: number;
  /** Whether this person counts towards the homepage university map. */
  showOnMap: boolean;
};

export type PublicApplicationSettings = {
  open: boolean;
  introduction: string;
  closedMessage: string;
  privacyPolicyVersion: string;
};

async function getPublishedManagedContent(
  key: ManagedContentKey,
): Promise<ManagedContentValue> {
  try {
    await ensureDatabase();
    const row = await database()
      .prepare("SELECT published_value FROM content_entries WHERE key = ? AND published_at IS NOT NULL")
      .bind(key)
      .first<{ published_value: string }>();
    return row
      ? coerceManagedContent(key, safeJson<unknown>(row.published_value, null))
      : defaultForKey(key);
  } catch {
    return defaultForKey(key);
  }
}

export async function getPublishedBasicContent(
  key: "homepage.hero" | "homepage.overview",
): Promise<BasicPageContent> {
  return getPublishedManagedContent(key) as Promise<BasicPageContent>;
}

// A single published-only read supplies the metadata and homepage sections.
export const getHomepageCopy = cache(async () => {
  const content = new Map<string, string>();
  try {
    await ensureDatabase();
    const rows = await database().prepare(
      `SELECT key, published_value FROM content_entries
       WHERE key IN ('homepage.hero', 'homepage.overview', 'homepage.editorial')
       AND published_at IS NOT NULL`,
    ).all<{ key: string; published_value: string }>();
    for (const row of rows.results) content.set(row.key, row.published_value);
  } catch {
    // Use the same defaults as the individual content loaders.
  }
  function read(key: ManagedContentKey) {
    const raw = content.get(key);
    return raw ? coerceManagedContent(key, safeJson<unknown>(raw, null)) : defaultForKey(key);
  }
  return {
    hero: read("homepage.hero") as BasicPageContent,
    overview: read("homepage.overview") as BasicPageContent,
    editorial: read("homepage.editorial") as HomepageEditorialContent,
  };
});

export async function getPublishedInfoPage(): Promise<InfoPageContent> {
  return getPublishedManagedContent("info.page") as Promise<InfoPageContent>;
}

export async function getPublishedSiteContact(): Promise<SiteContactContent> {
  return getPublishedManagedContent("site.contact") as Promise<SiteContactContent>;
}

const PUBLIC_TEAM_ROWS = `FROM team_members WHERE active = 1 AND consent_at IS NOT NULL
  ORDER BY group_name ASC, display_order ASC, name ASC, id ASC`;

// Resolve bylines without fetching biographies, photos or contact details.
export async function getPublicTeamNames(): Promise<Pick<PublicTeamMember, "name" | "groupName" | "stage">[]> {
  try {
    await ensureDatabase();
    const rows = await database().prepare("SELECT name, group_name, stage " + PUBLIC_TEAM_ROWS)
      .all<{ name: string; group_name: string; stage: string }>();
    return rows.results.map(row => ({
      name: row.name, groupName: row.group_name,
      stage: row.stage === "alumni" ? "alumni" : "current",
    }));
  } catch {
    return [];
  }
}

/**
 * Everyone who may be shown publicly: the profile is active and the person's
 * consent is on record. Alumni are included, marked by `stage`.
 */
export async function getPublicTeamMembers(): Promise<PublicTeamMember[]> {
  try {
    await ensureDatabase();
    const rows = await database()
      .prepare(
        `SELECT id, name, role, group_name, biography, photo_key, photo_alt, linkedin_url, display_order,
                university, university_latitude, university_longitude, stage, joined_at, left_at, show_on_map
         ${PUBLIC_TEAM_ROWS}`,
      )
      .all<{
        id: string;
        name: string;
        role: string;
        group_name: string;
        biography: string;
        photo_key: string | null;
        photo_alt: string | null;
        linkedin_url: string | null;
        display_order: number;
        university: string | null;
        university_latitude: number | null;
        university_longitude: number | null;
        stage?: string | null;
        joined_at?: number | null;
        left_at?: number | null;
        show_on_map?: number | null;
      }>();
    return rows.results.map((row) => ({
      id: row.id,
      name: row.name,
      role: row.role,
      groupName: row.group_name,
      biography: row.biography,
      photoKey: normaliseTeamPhotoPath(row.photo_key ?? ""),
      photoAlt: row.photo_alt ?? undefined,
      linkedInUrl: row.linkedin_url ?? undefined,
      university: row.university?.trim() || undefined,
      universityLatitude: row.university_latitude ?? undefined,
      universityLongitude: row.university_longitude ?? undefined,
      displayOrder: row.display_order,
      stage: row.stage === "alumni" ? "alumni" : "current",
      joinedAt: row.joined_at ?? undefined,
      leftAt: row.left_at ?? undefined,
      // Alumni are never on the map; others follow their own setting.
      showOnMap: row.stage !== "alumni" && row.show_on_map !== 0,
    }));
  } catch {
    return [];
  }
}

async function loadPublicApplicationSettings(): Promise<PublicApplicationSettings | null> {
  await ensureDatabase();
  const row = await database()
    .prepare(
      `SELECT open, introduction, closed_message, notification_recipients,
              privacy_policy_version, retention_days
       FROM application_settings WHERE id = 1`,
    )
    .first<{
      open: number;
      introduction: string;
      closed_message: string;
      notification_recipients: string;
      privacy_policy_version: string;
      retention_days: number | null;
    }>();
  if (!row) return null;
  const readiness = await currentRecruitmentIntakeReadiness({
    retentionDays: row.retention_days,
    privacyPolicyVersion: row.privacy_policy_version,
    notificationRecipients: safeJson<string[]>(
      row.notification_recipients,
      [],
    ),
  });
  return {
    open: Boolean(row.open) && Boolean(readiness?.ready),
    introduction: row.introduction,
    closedMessage: row.closed_message,
    privacyPolicyVersion: row.privacy_policy_version,
  };
}

export async function getPublicApplicationSettings(): Promise<PublicApplicationSettings> {
  const fallback = {
    open: false,
    introduction: "Join students from several universities who research and write about mergers and acquisitions. You will learn how deals work and contribute to the reports we publish.",
    closedMessage: "Applications are currently closed. Please follow our channels for the next recruitment window.",
    privacyPolicyVersion: CURRENT_APPLICATION_PRIVACY_VERSION,
  };
  try {
    return (await loadPublicApplicationSettings()) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Recruitment state for the site header; null when it cannot be determined. */
export async function getPublicApplicationsOpen(): Promise<boolean | null> {
  try {
    const settings = await loadPublicApplicationSettings();
    return settings ? settings.open : null;
  } catch {
    return null;
  }
}
