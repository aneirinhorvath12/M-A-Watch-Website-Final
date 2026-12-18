import type { Metadata } from "next";
import Link from "next/link";
import { chatGPTSignInPath, chatGPTSignOutPath, getChatGPTUser } from "@/app/chatgpt-auth";
import { AccountProfileForm } from "@/components/site/account-profile-form";
import { getAccountActor, isAdminActor } from "@/lib/admin-auth";
import { database } from "@/lib/platform";
import { normaliseTeamPhotoPath } from "@/lib/team-media";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your profile",
  robots: { index: false, follow: false },
};

type OwnProfileRow = {
  name: string;
  role: string;
  group_name: string;
  stage: string;
  university: string | null;
  biography: string;
  linkedin_url: string | null;
  photo_key: string | null;
  photo_alt: string | null;
  active: number;
  consent_at: number | null;
};

export default async function AccountPage() {
  const actor = await getAccountActor();

  if (!actor) {
    const identity = await getChatGPTUser();
    return (
      <main className="account-page">
        <div className="site-shell account-page__shell">
          <p className="eyebrow">Team members</p>
          <h1>Your profile</h1>
          <p className="account-page__lede">
            Sign in with the email address your M&amp;A Watch invitation was sent to. You can then add your details and
            choose whether you appear on the Team page.
          </p>
          {identity ? (
            <p className="account-page__status" role="alert">
              <span>
                <strong>{identity.email}</strong> is signed in, but no active invitation matches it. Invitations last
                seven days; ask an M&amp;A Watch administrator to send a new one.
              </span>
            </p>
          ) : null}
          <div className="account-form__actions">
            <a className="button" href={chatGPTSignInPath("/account")}>Sign in</a>
            {identity ? <a href={chatGPTSignOutPath("/account")}>Use another account</a> : null}
          </div>
        </div>
      </main>
    );
  }

  const profile = await database()
    .prepare(
      `SELECT name, role, group_name, stage, university, biography, linkedin_url, photo_key, photo_alt, active, consent_at
       FROM team_members WHERE account_id = ? LIMIT 1`,
    )
    .bind(actor.id)
    .first<OwnProfileRow>();
  const isPublic = Boolean(profile?.active) && profile?.consent_at != null;

  return (
    <main className="account-page">
      <div className="site-shell account-page__shell">
        <p className="eyebrow">Team members</p>
        <h1>Your profile</h1>
        {profile ? (
          <>
            <p className="account-page__lede">
              {profile.name}, {profile.stage === "alumni" ? `alumni (${profile.role})` : profile.role}
              {profile.university ? `, ${profile.university}` : ""}. To change your name, role or university, ask an
              administrator.
            </p>
            <p className="account-page__status">
              <span className={`account-page__dot ${isPublic ? "account-page__dot--live" : ""}`} aria-hidden="true" />
              <span>
                {isPublic
                  ? "Your profile is public on the Team page."
                  : profile.consent_at != null
                    ? "Your profile is currently hidden by an administrator."
                    : "Your profile is private. Nothing about you is on the website yet."}
              </span>
            </p>
            <AccountProfileForm
              profile={{
                biography: profile.biography,
                linkedInUrl: profile.linkedin_url ?? "",
                photoPath: normaliseTeamPhotoPath(profile.photo_key ?? ""),
                photoAlt: profile.photo_alt ?? "",
                consentGiven: profile.consent_at != null,
              }}
            />
          </>
        ) : (
          <p className="account-page__lede">
            No team profile is linked to {actor.email} yet. An administrator can link one from the Team screen.
          </p>
        )}
        <p className="account-page__footer">
          Signed in as {actor.email}. <a href={chatGPTSignOutPath("/")}>Sign out</a>
          {isAdminActor(actor) ? <> · <Link href="/admin">Administration</Link></> : null}
          {isPublic ? <> · <Link href="/team">View the Team page</Link></> : null}
        </p>
      </div>
    </main>
  );
}
