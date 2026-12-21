import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import Link from "next/link";
import { PolicyLayout } from "@/components/site/policy-layout";
import {
  APPLICANT_RETENTION_DAYS,
  CURRENT_APPLICATION_PRIVACY_VERSION,
} from "@/lib/data-policy";
import { ANALYTICS_RETENTION_DAYS } from "@/lib/analytics-policy";
import { getPublishedSiteContact } from "@/lib/public-content";
import { resolveTurnstile, type TurnstileEnv } from "@/lib/turnstile";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What personal information M&A Watch collects through this website, why we use it, who we share it with and your rights.",
  alternates: { canonical: "/privacy" },
};

// Shown only while Turnstile is configured, so the policy never describes a
// check that is not running.
const TURNSTILE_PRIVACY_SENTENCE =
  "The application form uses Cloudflare Turnstile to prevent automated submissions; Cloudflare receives your IP address and information about your browser to run this check.";

const PURPOSES = [
  {
    purpose: "Running recruitment",
    information: "Your application answers, CV, our internal notes and the status of your application",
    basis: "Legitimate interests: choosing new members for the society fairly and contacting applicants about their application",
  },
  {
    purpose: "Replying to messages",
    information: "Your name, email address and anything you include in your message",
    basis: "Legitimate interests: answering questions sent to the society",
  },
  {
    purpose: "Showing our team",
    information: "Name, role, team, photograph, short biography and LinkedIn link of current members",
    basis: "Consent: each member chooses what appears and can ask for it to be removed",
  },
  {
    purpose: "Crediting report authors",
    information: "Author names published with each report",
    basis: "Legitimate interests: crediting members for their published work",
  },
  {
    purpose: "Running and protecting the website",
    information: "Administrator account details, a record of administrative actions and short-lived anti-abuse records",
    basis: "Legitimate interests: keeping the website and the information on it secure",
  },
  {
    purpose: "Understanding how the website is used",
    information: "Daily aggregate counts that contain no personal information",
    basis: "Legitimate interests: improving the website",
  },
  {
    purpose: "Meeting legal duties",
    information: "Whatever information a legal duty or a valid legal request requires",
    basis: "Legal obligation",
  },
] as const;

export default async function PrivacyPage() {
  const contact = await getPublishedSiteContact();
  const email = <a href={`mailto:${contact.email}`}>{contact.email}</a>;
  return (
    <PolicyLayout
      eyebrow="Policies"
      title="Privacy policy"
      updated={`17 December 2026 · version ${CURRENT_APPLICATION_PRIVACY_VERSION}`}
      introduction="This policy explains what personal information M&A Watch collects through this website, why we use it, who we share it with, how long we keep it and the rights you have."
      sections={[
        {
          title: "Who we are",
          content: <>
            <p>M&amp;A Watch is a student-led society that publishes research on mergers, acquisitions and markets. For the information described in this policy, M&amp;A Watch is the controller: we decide how and why it is used.</p>
            <p>This policy covers people who visit the website, apply to join, contact us, appear on our team page, write our reports or help run the website. Send any privacy question or request to {email}.</p>
          </>,
        },
        {
          title: "Information we collect",
          content: <>
            <p>What we collect depends on how you use the website.</p>
            <ul>
              <li><strong>Visitors.</strong> You can read the website without an account. Our hosting provider processes your IP address and browser details to deliver pages and block abuse. We keep only daily aggregate counts and, for anti-abuse limits, a short-lived one-way code derived from your IP address that we cannot turn back into the address.</li>
              <li><strong>Applicants.</strong> Your name, university, email address, the divisions you apply to, years until graduation, CV, the version of this policy you acknowledged and when you submitted. Finance applicants can also give ranked industry preferences and a team lead preference. Our reviewers add notes and status updates to your application.</li>
              <li><strong>People who email us.</strong> Your email address, name and whatever you write to us.</li>
              <li><strong>Team members.</strong> The name, role, team, photograph, biography and LinkedIn link shown on the <Link href="/team">team page</Link>, supplied by the member.</li>
              <li><strong>Report authors.</strong> The names published with each report.</li>
              <li><strong>Website administrators.</strong> Name, email address, the identifier from the sign-in service, role, account status, the last sign-in time and a record of the changes made in the administration area.</li>
            </ul>
            <p>Paid training bookings are not open yet. When they open, payment will be handled by a payment provider and we will not see full card details. We will update this policy before bookings open.</p>
          </>,
        },
        {
          title: "How we use it and why",
          content: <>
            <p>UK data protection law requires a lawful basis for each use of personal information. The table below sets out ours.</p>
            <div className="policy-table-wrap">
              <table className="policy-table">
                <thead>
                  <tr><th scope="col">Purpose</th><th scope="col">Information</th><th scope="col">Lawful basis</th></tr>
                </thead>
                <tbody>
                  {PURPOSES.map((row) => (
                    <tr key={row.purpose}><th scope="row">{row.purpose}</th><td data-label="Information">{row.information}</td><td data-label="Lawful basis">{row.basis}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>Where we rely on legitimate interests, we have balanced them against your rights and you can object at any time. We do not sell personal information or use it for advertising.</p>
          </>,
        },
        {
          title: "CVs, sensitive information and decisions",
          content: <>
            <p>Please do not include sensitive information in your CV, such as health details, religious or political beliefs, sexual orientation or ethnic origin. We do not need it to assess your application and will not use it if it is included.</p>
            <p>No recruitment decision is made automatically. Every application is read and assessed by members of the society, and we do not use your information for profiling.</p>
          </>,
        },
        {
          title: "Who we share it with",
          content: <>
            <p>Inside the society, only committee members with an administrator account can see applications, and only those who need them for recruitment should open them. Viewing, exporting and downloading applications is recorded.</p>
            <p>We use service providers who act on our instructions and receive only what they need:</p>
            <ul>
              <li><strong>Cloudflare</strong> hosts the website, its database and private file storage.</li>
              <li><strong>OpenAI</strong> provides the sign-in service for website administrators. It is not used for applicants or visitors.</li>
              <li>An <strong>email provider</strong> sends automatic emails, such as application confirmations and notices to reviewers.</li>
              <li>A <strong>file scanning provider</strong> checks uploaded CVs for malware before anyone can open them.</li>
              <li>A <strong>document processing provider</strong> converts our published reports into web pages. It receives report files only, never applications.</li>
            </ul>
            <p>We can tell you which email, scanning and document providers we currently use if you ask. We will share information with others only where the law requires it, for example in response to a valid request from a court or regulator.</p>
          </>,
        },
        {
          title: "International transfers",
          content: <>
            <p>Some of our providers process information outside the United Kingdom. Where they do, we rely on safeguards recognised by UK law, such as adequacy regulations or the International Data Transfer Agreement and its addendum. You can ask us for details.</p>
          </>,
        },
        {
          title: "How long we keep it",
          content: <>
            <p>We keep personal information only for as long as we need it. Applications, CVs, notes and status history are kept for up to {APPLICANT_RETENTION_DAYS} days from submission and then deleted automatically. Analytics counts are deleted after {ANALYTICS_RETENTION_DAYS} days.</p>
            <p>The <Link href="/retention">data retention policy</Link> lists every type of information we hold, how long we keep it and how it is deleted.</p>
          </>,
        },
        {
          title: "How we protect it",
          content: <>
            <p>The website uses encrypted connections. CVs are held in private storage, cannot be opened until a malware scan has passed and are never available through a public link. The administration area requires sign-in, access depends on each administrator&apos;s role and administrative actions are recorded.</p>
            <p>If a personal data breach is likely to put your rights at risk, we will tell you and, where the law requires it, the Information Commissioner&apos;s Office.</p>
          </>,
        },
        {
          title: "Your rights",
          content: <>
            <p>Under UK data protection law you can ask us to:</p>
            <ul>
              <li>give you a copy of the personal information we hold about you;</li>
              <li>correct information that is wrong or incomplete;</li>
              <li>delete your information;</li>
              <li>restrict how we use it while a concern is resolved;</li>
              <li>stop using it where we rely on legitimate interests;</li>
              <li>send information you gave us to you or another organisation in a reusable format;</li>
              <li>withdraw your consent where we rely on consent, without affecting anything we did before.</li>
            </ul>
            <p>Email {email} to make a request. We may ask for enough information to confirm who you are. We will reply within one month, and there is normally no charge.</p>
          </>,
        },
        {
          title: "Cookies and analytics",
          content: <>
            <p>Public pages set no cookies and load no third-party tracking scripts.{resolveTurnstile(env as unknown as TurnstileEnv) ? <> {TURNSTILE_PRIVACY_SENTENCE}</> : null} If you sign in to the administration area, the sign-in service uses strictly necessary cookies to keep you signed in.</p>
            <p>Our own analytics keeps daily totals for events such as page views, report and PDF use, searches and filters, application page views, completed applications and broad categories of form errors. It does not store IP addresses, browser details, referring sites, full web addresses, search text, visitor or applicant identifiers or anything typed into a form. The totals are deleted after {ANALYTICS_RETENTION_DAYS} days. We will update this policy, and ask for consent where required, before adding cookies or another analytics service.</p>
          </>,
        },
        {
          title: "Complaints",
          content: <>
            <p>If you are unhappy with how we have handled your information, please contact us first at {email} so we can try to put it right.</p>
            <p>You also have the right to complain to the Information Commissioner&apos;s Office, the UK data protection regulator, at <a href="https://ico.org.uk/make-a-complaint/" rel="noreferrer">ico.org.uk</a> or on 0303 123 1113.</p>
          </>,
        },
        {
          title: "Changes to this policy",
          content: <>
            <p>We will update this policy when the way we handle personal information changes. The date and version at the top of the page show which version is current, and each application records the version the applicant acknowledged.</p>
            <p>See also our <Link href="/retention">data retention policy</Link> and <Link href="/terms">terms and content disclaimer</Link>.</p>
          </>,
        },
      ]}
    />
  );
}
