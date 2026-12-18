import Image from "next/image";
import { ActionForm } from "@/components/admin/ActionForm";
import { EmptyState, PageHeader, StatusBadge, adminStyles as styles } from "@/components/admin/AdminUI";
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

function stateOf(member: TeamRow): TeamLifecycleState {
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
      <label className={styles.label} htmlFor={`${fieldPrefix}-group`}>Team/group</label>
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
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-role`}>Role/title</label><input className={styles.input} id={`${fieldPrefix}-role`} name="role" defaultValue={member?.role} required /></div>
      <GroupField fieldPrefix={fieldPrefix} value={member?.group_name} />
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-university`}>University</label>
        <input aria-describedby={`${fieldPrefix}-university-hint`} className={styles.input} id={`${fieldPrefix}-university`} name="university" list="known-universities" defaultValue={member?.university ?? ""} maxLength={160} autoComplete="off" />
        <span className={styles.hint} id={`${fieldPrefix}-university-hint`}>Optional. Shown on their profile. Pick a suggestion where one fits.</span>
        {member?.stage === "alumni" ? null : <input type="hidden" name="showOnMapPresent" value="true" />}
        <label className={styles.checkboxRow}><input type="checkbox" name="showOnMap" value="true" defaultChecked={member ? Boolean(member.show_on_map) && member.stage === "current" : true} disabled={member?.stage === "alumni"} /> Count them on the homepage university map. Leave off for leadership; alumni are never counted.</label>
      </div>
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-university-latitude`}>University latitude</label>
        <input aria-describedby={`${fieldPrefix}-university-position-hint`} className={styles.input} id={`${fieldPrefix}-university-latitude`} name="universityLatitude" type="number" min="-90" max="90" step="any" defaultValue={member?.university_latitude ?? ""} placeholder="e.g. 51.5144" />
        <span className={styles.hint} id={`${fieldPrefix}-university-position-hint`}>Only needed for a university that is not suggested. Use decimal degrees, with south and west as negative numbers.</span>
      </div>
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-university-longitude`}>University longitude</label>
        <input aria-describedby={`${fieldPrefix}-university-position-hint`} className={styles.input} id={`${fieldPrefix}-university-longitude`} name="universityLongitude" type="number" min="-180" max="180" step="any" defaultValue={member?.university_longitude ?? ""} placeholder="e.g. -0.1165" />
      </div>
      <div className={styles.fieldWide}><label className={styles.label} htmlFor={`${fieldPrefix}-biography`}>Short biography</label><textarea className={styles.textarea} id={`${fieldPrefix}-biography`} name="biography" defaultValue={member?.biography} maxLength={1500} /></div>
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-order`}>Display order</label><input className={styles.input} id={`${fieldPrefix}-order`} name="displayOrder" type="number" min="0" max="10000" defaultValue={member?.display_order ?? 0} /></div>
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-linkedin`}>LinkedIn URL</label><input className={styles.input} id={`${fieldPrefix}-linkedin`} name="linkedInUrl" type="text" inputMode="url" autoComplete="off" placeholder="linkedin.com/in/their-name" defaultValue={member?.linkedin_url ?? ""} /></div>
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-photo-upload`}>{member?.photo_key ? "Replace photograph" : "Upload photograph"}</label>
        <input aria-describedby={`${fieldPrefix}-photo-hint`} className={styles.input} id={`${fieldPrefix}-photo-upload`} name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
        <span className={styles.hint} id={`${fieldPrefix}-photo-hint`}>Optional JPEG, PNG or WebP, up to 5 MB. Large pixel dimensions are rejected.</span>
      </div>
      <div className={styles.fieldThird}>
        <label className={styles.label} htmlFor={`${fieldPrefix}-photo-path`}>Existing same-site path</label>
        <input className={styles.input} id={`${fieldPrefix}-photo-path`} name="photoKey" defaultValue={member?.photo_key ?? ""} placeholder="Optional advanced fallback" />
        <span className={styles.hint}>Uploading a file replaces this path. Leave both blank for initials.</span>
      </div>
      <div className={styles.fieldThird}><label className={styles.label} htmlFor={`${fieldPrefix}-photo-alt`}>Photo alternative text</label><input className={styles.input} id={`${fieldPrefix}-photo-alt`} name="photoAlt" defaultValue={member?.photo_alt ?? ""} maxLength={220} /></div>
      {member?.photo_key ? (
        <div className={styles.fieldHalf}>
          <Image src={member.photo_key} alt={member.photo_alt ?? "Current team photograph"} width={96} height={96} unoptimized />
          <label className={styles.checkboxRow}><input type="checkbox" name="removePhoto" value="true" /> Remove the current photograph</label>
        </div>
      ) : null}
      {member ? <div className={styles.fieldHalf}><input type="hidden" name="updatedAt" value={member.updated_at} /><input type="hidden" name="activePresent" value="true" /><label className={styles.checkboxRow}><input type="checkbox" name="active" value="true" defaultChecked={Boolean(member.active)} /> Visible. Untick to hide this profile everywhere, whatever its stage.</label></div> : <div className={styles.fieldWide}><label className={styles.label} htmlFor="new-team-member-stage">Stage</label><select className={styles.select} id="new-team-member-stage" name="stage" defaultValue="current"><option value="current">Current team</option><option value="alumni">Alumni</option></select><label className={styles.checkboxRow}><input type="checkbox" name="consentConfirmed" value="true" /> They have agreed to appear on the public website. Leave unticked to keep the profile private until they consent.</label></div>}
    </div>
  );
}

export default async function TeamAdminPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  await requireAdmin("/admin/team");
  const { stage } = await searchParams;
  const filter = FILTERS.find((item) => item.value === stage)?.value ?? "all";
  const members = await database().prepare(
    `SELECT team.*, account.email AS account_email, account.status AS account_status, account.role AS account_role,
            recorder.name AS consent_by_name
     FROM team_members team
     LEFT JOIN admin_users account ON account.id = team.account_id
     LEFT JOIN admin_users recorder ON recorder.id = team.consent_by
     ORDER BY team.group_name COLLATE NOCASE, team.display_order, team.name COLLATE NOCASE`,
  ).all<TeamRow>();
  // Most senior group first, matching the public page; other groups follow.
  const rank = (group: string) => {
    const index = TEAM_GROUP_NAMES.findIndex((name) => name.toLowerCase() === group.trim().toLowerCase());
    return index === -1 ? TEAM_GROUP_NAMES.length : index;
  };
  const everyone = members.results
    .map((member) => ({ member, state: stateOf(member) }))
    .sort((a, b) => rank(a.member.group_name) - rank(b.member.group_name));
  const count = (value: TeamLifecycleState | "all") =>
    value === "all" ? everyone.length : everyone.filter((item) => item.state === value).length;
  const shown = filter === "all" ? everyone : everyone.filter((item) => item.state === filter);
  return (
    <>
      <datalist id="known-universities">
        {KNOWN_UNIVERSITIES.map((university) => <option key={university.name} value={university.name} />)}
      </datalist>
      <PageHeader eyebrow="Website" title="Team" description="Accepted applicants arrive here automatically with a private profile. A profile goes on the website once the person consents, and moves to the Alumni list when they leave." />
      <nav className={styles.inlineActions} aria-label="Filter team by stage">
        {FILTERS.map((item) => (
          <Link key={item.value} className={item.value === filter ? styles.buttonSecondary : styles.buttonQuiet} href={item.value === "all" ? "/admin/team" : `/admin/team?stage=${item.value}`} aria-current={item.value === filter ? "page" : undefined}>
            {item.label} ({count(item.value)})
          </Link>
        ))}
      </nav>
      <section className={styles.panel}>
        <div className={styles.panelHeader}><h2 className={styles.panelTitle}>{FILTERS.find((item) => item.value === filter)?.label}</h2><span className={styles.panelMeta}>{shown.length} of {everyone.length}</span></div>
        {shown.length ? <div className={styles.panelBody}>{shown.map(({ member, state }) => <details key={member.id} className={styles.panel} open={false}><summary className={styles.panelHeader}><span className={styles.primaryCell}>{member.name}<span className={styles.secondaryCell}>{member.role} · {member.group_name}{member.university ? ` · ${member.university}` : ""}</span></span><StatusBadge value={TEAM_LIFECYCLE_LABELS[state]} /></summary><div className={styles.panelBody}><LifecycleActions member={member} /><ActionForm action={`/api/admin/team/${member.id}`} method="PATCH" mode="form-data" submitLabel="Save team member"><MemberFields member={member} /></ActionForm></div></details>)}</div> : <EmptyState title={everyone.length ? "Nobody at this stage" : "No team records yet"}>{everyone.length ? "Choose another stage above." : "Accept an applicant, or add a team member below."}</EmptyState>}
      </section>
      <section className={styles.panel}>
        <details>
          <summary className={styles.panelHeader}><h2 className={styles.panelTitle}>Add a team member or alumnus who did not apply through the website</h2><span className={styles.panelMeta}>Photographs are optional</span></summary>
          <div className={styles.panelBody}><ActionForm action="/api/admin/team" mode="form-data" submitLabel="Add team member"><MemberFields /></ActionForm></div>
        </details>
      </section>
    </>
  );
}
