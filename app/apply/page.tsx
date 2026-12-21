import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { ApplicationForm } from "@/components/site/application-form";
import { PageIntro } from "@/components/site/page-intro";
import { getPublicApplicationSettings } from "@/lib/public-content";
import { resolveTurnstile, type TurnstileEnv } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Apply",
  description:
    "Apply to join the Finance, Legal or Markets division at M&A Watch.",
  alternates: { canonical: "/apply" },
};

export default async function ApplyPage() {
  const settings = await getPublicApplicationSettings();
  return (
    <main className="apply-page">
      <PageIntro
        eyebrow="Applications / 2026"
        title="Apply to join M&A Watch"
        tone="dark"
        aside={<span className="status-pill" data-open={settings.open}><span aria-hidden="true" /> {settings.open ? "Applications open" : "Applications closed"}</span>}
      >
        <p>{settings.introduction}</p>
      </PageIntro>

      <section className="apply-overview section-pad">
        <div className="site-shell apply-overview__grid">
          <div className="apply-overview__aside">
            <p className="section-index">Before you begin</p>
            <h2>How to apply</h2>
            <p>
              You can apply to Finance, Legal or Markets, or to all three on the same form. You
              don&apos;t need any previous deal experience. We are looking for people who are
              curious, think clearly and want to improve.
            </p>
            <dl>
              <div><dt>Time</dt><dd>About 5 minutes</dd></div>
              <div><dt>You will need</dt><dd>A PDF copy of your CV</dd></div>
              <div><dt>File limit</dt><dd>10 MB</dd></div>
            </dl>
          </div>
          <div className="apply-overview__form">
            {settings.open ? (
              <ApplicationForm
                turnstileSiteKey={resolveTurnstile(env as unknown as TurnstileEnv)?.siteKey}
              />
            ) : (
              <div className="application-form" role="status">
                <div className="form-section-heading">
                  <span aria-hidden="true">—</span>
                  <div><h2>Applications are closed</h2><p>{settings.closedMessage}</p></div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
