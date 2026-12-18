import { notFound } from "next/navigation";
import Image from "next/image";
import { ActionForm } from "@/components/admin/ActionForm";
import { directoryPage, DirectoryPager, EmptyState, PageHeader, StatusBadge, adminStyles as styles } from "@/components/admin/AdminUI";
import { requireAdmin } from "@/lib/admin-auth";
import { database } from "@/lib/platform";
import Link from "next/link";
import {
  TEAM_GROUP_NAMES,
  TEAM_LIFECYCLE_LABELS,
  teamLifecycleState,
  type TeamLifecycleState,
} from "@/lib/team-lifecycle";
import { formatAdminDate } from "@/lib/admin-data";
import { KNOWN_UNIVERSITIES } from "@/lib/universities";

export const dynamic = "force-dynamic";

type TeamRow = {
  id: string; name: string; role: string; group_name: string; photo_key: string | null; photo_alt: string | null;
  biography: string; linkedin_url: string | null; display_order: number; active: number;
  university: string | null; university_latitude: number | null; university_longitude: number | null;
  updated_at: number; show_on_map: number;
  stage: "current" | "alumni"; consent_at: number | null; consent_by: string | null;
  account_id: string | null; applicant_id: string | null; joined_at: number | null; left_at: number | null;
  account_email: string | null; account_status: "invited" | "active" | "disabled" | null; account_role: string | null;
  consent_by_name: string | null;
};

const FILTERS: { value: TeamLifecycleState | "all"; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "live", label: "Live" },
  { value: "invited", label: "Invited" },
  { value: "awaiting_consent", label: "Awaiting consent" },
  { value: "alumni", label: "Alumni" },
  { value: "hidden", label: "Hidden" },
];

type DirectoryRow = Pick<TeamRow, "id" | "name" | "role" | "group_name" | "university" | "active" |
  "stage" | "consent_at" | "account_status" | "account_email">;

function stateOf(member: DirectoryRow): TeamLifecycleState {
  return teamLifecycleState({
    active: Boolean(member.active),
    stage: member.stage,
    consentAt: member.consent_at,
    accountStatus: member.account_status,
  });
}

function GroupField({ fieldPrefix, value }: { fieldPrefix: string; value?: string }) {
  const standard = TEAM_GROUP_NAMES as readonly string[];
  return (
    <div className={styles.fieldThird}>
      <label className={styles.label} htmlFor={`${fieldPrefix}-group`}>Group</label>
      <select className={styles.select} id={`${fieldPrefix}-group`} name="groupName" defaultValue={value ?? "Analysts"} required>
        {TEAM_GROUP_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
        {value && !standard.includes(value) ? <option value={value}>{value}</option> : null}
      </select>
    </div>
  );
}

function consentSummary(member: TeamRow): string {
  if (member.consent_at === null) return "No consent on record, so this profile is not on the website.";
  const when = formatAdminDate(member.consent_at);
  if (!member.consent_by) return `Public before consent records began (${when}).`;
  return member.consent_by === member.account_id
    ? `Consent given by the member on ${when}.`
    : `Consent recorded on their behalf by ${member.consent_by_name ?? "an administrator"} on ${when}.`;
}

function LifecycleActions({ member }: { member: TeamRow }) {
  const action = `/api/admin/team/${member.id}/lifecycle`;
  const memberSignIn = member.account_role === "member";
  return (
    <div className={styles.formGrid}>
      <div className={styles.fieldWide}>
        <p className={styles.hint}>
          {consentSummary(member)}{" "}
          {member.account_email
            ? `Sign-in: ${member.account_email} (${memberSignIn ? member.account_status : "administrator account"}).`
            : "They have no sign-in, so only administrators can edit this profile."}
        </p>
      </div>
      <div className={`${styles.fieldWide} ${styles.inlineActions}`}>
        {member.consent_at === null ? (
          <ActionForm action={action} submitLabel="Record consent on their behalf" buttonTone="secondary" confirmation={`Confirm that ${member.name} has agreed to appear on the public website. This is recorded under your name.`}>
            <input type="hidden" name="action" value="record_consent" /><input type="hidden" name="confirmed" value="true" />
          </ActionForm>
        ) : (
          <ActionForm action={action} submitLabel="Withdraw consent" buttonTone="quiet" confirmation={`Take ${member.name} off the public website until consent is given again?`}>
            <input type="hidden" name="action" value="withdraw_consent" />
          </ActionForm>
        )}
        {member.stage === "current" ? (
          <ActionForm action={action} submitLabel="Move to alumni" buttonTone="secondary" confirmation={`Move ${member.name} to alumni?`}>
            <input type="hidden" name="action" value="move_to_alumni" />
          </ActionForm>
        ) : (
          <ActionForm action={action} submitLabel="Return to current team" buttonTone="secondary">
            <input type="hidden" name="action" value="restore_current" />
          </ActionForm>
        )}
        {member.account_id ? (
          <ActionForm action={action} submitLabel={memberSignIn ? "Revoke sign-in" : "Unlink administrator account"} buttonTone="quiet" confirmation={`Stop ${member.name} editing this profile?`}>
            <input type="hidden" name="action" value="revoke_access" />
          </ActionForm>
        ) : null}
      </div>
      {!member.account_id || (memberSignIn && member.account_status !== "active") ? (
        <div className={styles.fieldWide}>
          <ActionForm action={action} submitLabel={member.account_id ? "Send invitation again" : "Invite to manage this profile"} buttonTone="secondary">
            <input type="hidden" name="action" value="invite" />
            <label className={styles.label} htmlFor={`${member.id}-invite-email`}>Their email address</label>
            <input className={styles.input} id={`${member.id}-invite-email`} name="email" type="email" defaultValue={member.account_email ?? ""} required autoComplete="off" />
            <span className={styles.hint}>They sign in with this address, add their own photograph, biography and LinkedIn, and choose whether to appear publicly.</span>
          </ActionForm>
        </div>
      ) : null}
    </div>
  );
}

function MemberFields({ member }: { member?: TeamRow }) {
  const fieldPrefix = member?.id ?? "new-team-member";
  return (
    <div className={styles.formGrid}>
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-name`}>Name</label><input className={styles.input} id={`${fieldPrefix}-name`} name="name" defaultValue={member?.name} required /></div>
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-role`}>Role</label><input className={styles.input} id={`${fieldPrefix}-role`} name="role" defaultValue={member?.role} required /></div>
      <GroupField fieldPrefix={fieldPrefix} value={member?.group_name} />
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-university`}>University</label>
        <input aria-describedby={`${fieldPrefix}-university-hint`} className={styles.input} id={`${fieldPrefix}-university`} name="university" list="known-universities" defaultValue={member?.university ?? ""} maxLength={160} autoComplete="off" />
        <span className={styles.hint} id={`${fieldPrefix}-university-hint`}>Optional. Shown on their profile. Pick a suggestion where one fits.</span>
        {member?.stage === "alumni" ? null : <input type="hidden" name="showOnMapPresent" value="true" />}
        <label className={styles.checkboxRow}><input type="checkbox" name="showOnMap" value="true" defaultChecked={member ? Boolean(member.show_on_map) && member.stage === "current" : true} disabled={member?.stage === "alumni"} /> Count them on the homepage university map. Exclude leadership. Alumni are never counted.</label>
      </div>
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-linkedin`}>LinkedIn URL</label><input className={styles.input} id={`${fieldPrefix}-linkedin`} name="linkedInUrl" type="text" inputMode="url" autoComplete="off" placeholder="linkedin.com/in/their-name" defaultValue={member?.linkedin_url ?? ""} /></div>
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-photo-upload`}>{member?.photo_key ? "Replace photograph" : "Upload photograph"}</label>
        <input aria-describedby={`${fieldPrefix}-photo-hint`} className={styles.input} id={`${fieldPrefix}-photo-upload`} name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
        <span className={styles.hint} id={`${fieldPrefix}-photo-hint`}>JPEG, PNG or WebP up to 5 MB.</span>
        <label className={styles.label} htmlFor={`${fieldPrefix}-photo-alt`}>Photo description (required with a photo)</label><input className={styles.input} id={`${fieldPrefix}-photo-alt`} name="photoAlt" defaultValue={member?.photo_alt ?? ""} maxLength={220} />
      </div>
      <div className={styles.fieldWide}><label className={styles.label} htmlFor={`${fieldPrefix}-biography`}>Short biography</label><textarea className={styles.textarea} id={`${fieldPrefix}-biography`} name="biography" defaultValue={member?.biography} maxLength={1500} /></div>
      {member?.photo_key ? (
        <div className={styles.fieldHalf}>
          <Image src={member.photo_key} alt={member.photo_alt ?? "Current team photograph"} width={96} height={96} unoptimized />
          <label className={styles.checkboxRow}><input type="checkbox" name="removePhoto" value="true" /> Remove the current photograph</label>
        </div>
      ) : null}
      {member ? <div className={styles.fieldHalf}><input type="hidden" name="updatedAt" value={member.updated_at} /><input type="hidden" name="activePresent" value="true" /><label className={styles.checkboxRow}><input type="checkbox" name="active" value="true" defaultChecked={Boolean(member.active)} /> Show on the website once consent is recorded.</label></div> : <div className={styles.fieldWide}><label className={styles.label} htmlFor="new-team-member-stage">Stage</label><select className={styles.select} id="new-team-member-stage" name="stage" defaultValue="current"><option value="current">Current team</option><option value="alumni">Alumni</option></select><label className={styles.checkboxRow}><input type="checkbox" name="consentConfirmed" value="true" /> They have agreed to appear on the public website. Leave unticked to keep the profile private until they consent.</label></div>}
      <details className={styles.fieldWide}>
        <summary>More options</summary>
        <div className={styles.formGrid}>
          <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-order`}>Display order</label><input className={styles.input} id={`${fieldPrefix}-order`} name="displayOrder" type="number" min="0" max="10000" defaultValue={member?.display_order ?? 0} /></div>
          <div className={styles.fieldThird}>
            <label className={styles.label} htmlFor={`${fieldPrefix}-university-latitude`}>University latitude</label>
            <input aria-describedby={`${fieldPrefix}-university-position-hint`} className={styles.input} id={`${fieldPrefix}-university-latitude`} name="universityLatitude" type="number" min="-90" max="90" step="any" defaultValue={member?.university_latitude ?? ""} placeholder="e.g. 51.5144" />
            <span className={styles.hint} id={`${fieldPrefix}-university-position-hint`}>Only needed for a university that is not suggested. Use decimal degrees, with south and west as negative numbers.</span>
          </div>
          <div className={styles.fieldThird}>
            <label className={styles.label} htmlFor={`${fieldPrefix}-university-longitude`}>University longitude</label>
            <input aria-describedby={`${fieldPrefix}-university-position-hint`} className={styles.input} id={`${fieldPrefix}-university-longitude`} name="universityLongitude" type="number" min="-180" max="180" step="any" defaultValue={member?.university_longitude ?? ""} placeholder="e.g. -0.1165" />
          </div>
          <div className={styles.fieldThird}>
            <label className={styles.label} htmlFor={`${fieldPrefix}-photo-path`}>Existing same-site path</label>
            <input className={styles.input} id={`${fieldPrefix}-photo-path`} name="photoKey" defaultValue={member?.photo_key ?? ""} placeholder="Optional advanced fallback" />
            <span className={styles.hint}>Uploading a file replaces this path. Leave both blank for initials.</span>
          </div>
        </div>
      </details>
    </div>
  );
}

type TeamParams = { q?: string; stage?: string; group?: string; page?: string; profile?: string };

async function ProfileEditor({ id, back }: { id: string; back: string }) {
  const member = id === "new" ? null : await database().prepare(
    `SELECT team.*, account.email AS account_email, account.status AS account_status, account.role AS account_role,
            recorder.name AS consent_by_name
     FROM team_members team
     LEFT JOIN admin_users account ON account.id = team.account_id
     LEFT JOIN admin_users recorder ON recorder.id = team.consent_by
     WHERE team.id = ? LIMIT 1`,
  ).bind(id).first<TeamRow>();
  if (id !== "new" && !member) notFound();

  return (
    <>
      <PageHeader eyebrow="Team" title={member?.name ?? "Add person"}
        actions={<Link className={styles.buttonQuiet} href={back}>← Back to team</Link>} />
      <datalist id="known-universities">
        {KNOWN_UNIVERSITIES.map(university => <option key={university.name} value={university.name} />)}
      </datalist>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Profile</h2>
          {member && <StatusBadge value={TEAM_LIFECYCLE_LABELS[stateOf(member)]} />}
        </div>
        <div className={styles.panelBody}>
          <ActionForm key={id} action={member ? `/api/admin/team/${member.id}` : "/api/admin/team"}
            method={member ? "PATCH" : "POST"} mode="form-data" submitLabel={member ? "Save changes" : "Add person"}
            redirectTo={member ? undefined : back}>
            <MemberFields member={member ?? undefined} />
          </ActionForm>
        </div>
      </section>
      {member && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}><h2 className={styles.panelTitle}>Consent and account access</h2></div>
          <div className={styles.panelBody}><LifecycleActions member={member} /></div>
        </section>
      )}
    </>
  );
}

export default async function TeamAdminPage({ searchParams }: { searchParams: Promise<TeamParams> }) {
  await requireAdmin("/admin/team");
  const params = await searchParams;
  const stage = FILTERS.find(item => item.value === params.stage)?.value ?? "all";
  const group = typeof params.group === "string" ? params.group : "";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 254) : "";
  const requested = Number(params.page);
  const pageNumber = Number.isSafeInteger(requested) && requested > 1 ? requested : 1;
  function url(page: number, profile?: string) {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (group) query.set("group", group);
    if (stage !== "all") query.set("stage", stage);
    if (page > 1) query.set("page", String(page));
    if (profile) query.set("profile", profile);
    return query.size ? `/admin/team?${query}` : "/admin/team";
  }
  if (typeof params.profile === "string" && params.profile) {
    return <ProfileEditor id={params.profile} back={url(pageNumber)} />;
  }

  // Only load the fields needed to find people. Full profiles are fetched one at a time.
  const { results } = await database().prepare(
    `SELECT team.id, team.name, team.role, team.group_name, team.university, team.active,
            team.stage, team.consent_at, account.email AS account_email, account.status AS account_status
     FROM team_members team LEFT JOIN admin_users account ON account.id = team.account_id
     ORDER BY team.name COLLATE NOCASE, team.id`,
  ).all<DirectoryRow>();
  const groups = [...new Set([...TEAM_GROUP_NAMES, ...results.map(member => member.group_name)])];
  const search = q.toLowerCase();
  const matches = results.filter(member =>
    (!group || member.group_name === group) &&
    (stage === "all" || stateOf(member) === stage) &&
    (!search || [member.name, member.account_email, member.role, member.university, member.group_name]
      .some(value => value?.toLowerCase().includes(search)))
  );
  const { page, pages, shown } = directoryPage(matches, params.page);

  return (
    <>
      <PageHeader eyebrow="Website" title="Team"
        actions={<Link className={styles.button} prefetch={false} href={url(page, "new")}>Add person</Link>} />
      <form className={styles.filters} method="get" aria-label="Filter team" key={url(1)}>
        <div className={styles.fieldHalf}>
          <label className={styles.label} htmlFor="team-search">Search</label>
          <input className={styles.input} type="search" id="team-search" name="q" defaultValue={q}
            placeholder="Name, email, role or university" maxLength={254} />
        </div>
        <div className={styles.fieldQuarter}>
          <label className={styles.label} htmlFor="team-group">Group</label>
          <select className={styles.select} id="team-group" name="group" defaultValue={group}>
            <option value="">All groups</option>
            {groups.map(name => <option value={name} key={name}>{name}</option>)}
          </select>
        </div>
        <div className={styles.fieldQuarter}>
          <label className={styles.label} htmlFor="team-status">Status</label>
          <select className={styles.select} id="team-status" name="stage" defaultValue={stage}>
            {FILTERS.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
          </select>
        </div>
        <div className={`${styles.fieldWide} ${styles.inlineActions}`}>
          <button type="submit" className={styles.button}>Apply filters</button>
          <Link className={styles.buttonQuiet} href="/admin/team">Clear</Link>
          <span className={styles.panelMeta}>{matches.length} of {results.length} profiles</span>
        </div>
      </form>
      <section className={styles.panel} aria-label="Team directory">
        {shown.length ? shown.map(member => (
          <Link key={member.id} href={url(page, member.id)} className={styles.teamRow} prefetch={false}>
            <span><strong>{member.name}</strong><span className={styles.secondaryCell}>{member.role}</span></span>
            <span>{member.university}</span>
            <StatusBadge value={TEAM_LIFECYCLE_LABELS[stateOf(member)]} />
            <span>Edit <span aria-hidden="true">→</span></span>
          </Link>
        )) : <EmptyState title={results.length ? "No matching profiles" : "No team members yet"}>
          {results.length ? <Link href="/admin/team">Clear the filters</Link> : "Add a person or accept an applicant to get started."}
        </EmptyState>}
        <DirectoryPager page={page} pages={pages} url={url} />
      </section>
    </>
  );
}
