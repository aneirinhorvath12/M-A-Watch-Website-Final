import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { directoryPage, DirectoryPager, EmptyState, PageHeader, StatusBadge, adminStyles as styles } from "@/components/admin/AdminUI";
import { requireSuperUser } from "@/lib/admin-auth";
import { formatAdminDate, listUserAccounts, titleCaseStatus, type AccountFilters } from "@/lib/admin-data";
import { currentRecruitmentOperationsStatus } from "@/lib/recruitment-runtime";
import { hasRecentMaintenanceSuccess } from "@/lib/maintenance-state";

export const dynamic = "force-dynamic";

export default async function UsersPage({ searchParams }: { searchParams: Promise<AccountFilters & { page?: string }> }) {
  const actor = await requireSuperUser("/admin/users");
  const { emailProvider } = currentRecruitmentOperationsStatus();
  const recentRun = await hasRecentMaintenanceSuccess();
  const params = await searchParams;
  const { users, total, filters, activeSupers } = await listUserAccounts(params);
  const { page, pages, shown } = directoryPage(users, params.page);
  function url(number: number) {
    const query = new URLSearchParams(filters);
    query.set("page", String(number));
    return `/admin/users?${query}`;
  }

  return (
    <>
      <PageHeader eyebrow="Governance" title="User accounts" description="Members can edit their own profile. Admins can manage the site and applications. Super Users can also manage accounts." />
      <form className={styles.filters} method="get" aria-label="Filter user accounts" key={JSON.stringify(filters)}>
        <div className={styles.fieldHalf}>
          <label className={styles.label} htmlFor="account-search">Search</label>
          <input className={styles.input} type="search" id="account-search" name="q" defaultValue={filters.q} maxLength={254} placeholder="Name, email, team role or alumni" />
        </div>
        <div className={styles.fieldQuarter}>
          <label className={styles.label} htmlFor="account-role">Account role</label>
          <select className={styles.select} id="account-role" name="role" defaultValue={filters.role}>
            <option value="">All roles</option>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
            <option value="super_user">Super User</option>
          </select>
        </div>
        <div className={styles.fieldQuarter}>
          <label className={styles.label} htmlFor="account-status">Status</label>
          <select className={styles.select} id="account-status" name="status" defaultValue={filters.status}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="invited">Invited</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
        <div className={`${styles.fieldWide} ${styles.inlineActions}`}>
          <button type="submit" className={styles.button}>Apply filters</button>
          <Link className={styles.buttonQuiet} href="/admin/users">Clear</Link>
          <span className={styles.panelMeta}>{users.length} of {total} accounts</span>
        </div>
      </form>
      <section className={styles.panel} aria-label="Account directory">
        {users.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Account</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Invitation</th><th>Controls</th></tr></thead>
              <tbody>
                {shown.map((user) => {
                  const finalActiveSuper = user.role === "super_user" && user.status === "active" && activeSupers === 1;
                  const self = user.id === actor.id;
                  return (
                    <tr key={user.id}>
                      <td>
                        <span className={styles.primaryCell}>{user.name}{self ? " (you)" : ""}</span>
                        <span className={styles.secondaryCell}>{user.email}</span>
                        {user.team_role && <span className={styles.secondaryCell}>{user.team_stage === "alumni" ? "Alumni · " : ""}{user.team_role}</span>}
                      </td>
                      <td>
                        {user.role === "member" ? (
                          <span>Member</span>
                        ) : finalActiveSuper ? (
                          <><span>{titleCaseStatus(user.role)}</span><span className={styles.secondaryCell}>Protected role</span></>
                        ) : (
                          <ActionForm action={`/api/admin/users/${user.id}`} method="PATCH" submitLabel="Change role" buttonTone="quiet" confirmation={`Change ${user.name}’s account role?`}>
                            <input type="hidden" name="action" value="set_role" /><input type="hidden" name="confirmed" value="true" />
                            <select className={styles.select} name="role" defaultValue={user.role} aria-label={`Role for ${user.name}`}>
                              <option value="admin">Admin</option><option value="super_user">Super User</option>
                            </select>
                          </ActionForm>
                        )}
                      </td>
                      <td><StatusBadge value={titleCaseStatus(user.status)} />{finalActiveSuper ? <span className={styles.secondaryCell}>Final active Super User</span> : null}</td>
                      <td>{formatAdminDate(user.last_login_at, true)}</td>
                      <td>{user.status === "invited" ? formatAdminDate(user.invitation_expires_at, true) : "—"}</td>
                      <td>
                        {user.role === "member" ? (
                          user.team_id ? (
                            <Link className={styles.buttonQuiet} prefetch={false} href={`/admin/team?profile=${encodeURIComponent(user.team_id)}`}>
                              Manage in Team
                            </Link>
                          ) : <span className={styles.secondaryCell}>No linked profile</span>
                        ) : (
                          <div className={styles.inlineActions}>
                            {user.status === "invited" ? <>
                              <ActionForm action={`/api/admin/users/${user.id}`} method="PATCH" submitLabel="Resend" buttonTone="quiet"><input type="hidden" name="action" value="resend" /></ActionForm>
                              <ActionForm action={`/api/admin/users/${user.id}`} method="PATCH" submitLabel="Revoke" buttonTone="danger" confirmation={`Revoke ${user.name}’s pending invitation?`}><input type="hidden" name="action" value="revoke" /><input type="hidden" name="confirmed" value="true" /></ActionForm>
                            </> : null}
                            {user.status === "active" && !self ? <ActionForm action={`/api/admin/users/${user.id}`} method="PATCH" submitLabel="Disable" buttonTone="danger" confirmation={`Disable ${user.name}? Their next administrative request will be denied.`}><input type="hidden" name="action" value="disable" /><input type="hidden" name="confirmed" value="true" /></ActionForm> : null}
                            {user.status === "disabled" ? <ActionForm action={`/api/admin/users/${user.id}`} method="PATCH" submitLabel="Reactivate" buttonTone="secondary" confirmation={`Reactivate ${user.name}?`}><input type="hidden" name="action" value="reactivate" /><input type="hidden" name="confirmed" value="true" /></ActionForm> : null}
                            {self ? <span className={styles.secondaryCell}>Self-disable unavailable</span> : null}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No accounts match">
            Try another search or <Link href="/admin/users">clear the filters</Link>.
          </EmptyState>
        )}
        <DirectoryPager page={page} pages={pages} url={url} />
      </section>

      <div className={emailProvider && recentRun ? styles.noticeSuccess : styles.noticeWarning}>
        {emailProvider
          ? `${emailProvider} credentials detected. ${recentRun
            ? "Maintenance ran within the last 20 minutes. Check delivery before resending an invitation."
            : "No maintenance run has completed in the last 20 minutes. Invitations and account notices may be delayed."}`
          : "Connect an email provider to deliver queued invitations and account notices."}
        {" "}The identity provider manages passwords and multi-factor authentication.
      </div>
      <section className={styles.panel}>
        <div className={styles.panelHeader}><h2 className={styles.panelTitle}>Invite an administrator</h2><span className={styles.panelMeta}>Invitation expires after seven days</span></div>
        <div className={styles.panelBody}>
          <ActionForm action="/api/admin/users" submitLabel="Create invitation">
            <div className={styles.formGrid}>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="invite-name">Name</label><input className={styles.input} id="invite-name" name="name" required maxLength={120} /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="invite-email">Email</label><input className={styles.input} id="invite-email" name="email" type="email" required maxLength={254} /></div>
              <div className={styles.fieldThird}><label className={styles.label} htmlFor="invite-role">Role</label><select className={styles.select} id="invite-role" name="role" defaultValue="admin"><option value="admin">Admin</option><option value="super_user">Super User</option></select></div>
            </div>
          </ActionForm>
        </div>
      </section>

    </>
  );
}
