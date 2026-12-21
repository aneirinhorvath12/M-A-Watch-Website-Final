import type { Metadata } from "next";
import Link from "next/link";
import { PolicyLayout } from "@/components/site/policy-layout";
import {
  APPLICANT_RETENTION_DAYS,
  CURRENT_APPLICATION_PRIVACY_VERSION,
} from "@/lib/data-policy";
import { ANALYTICS_RETENTION_DAYS } from "@/lib/analytics-policy";
import { getPublishedSiteContact } from "@/lib/public-content";

export const metadata: Metadata = {
  title: "Data retention policy",
  description:
    "How long M&A Watch keeps each type of information collected through this website and how it is deleted.",
  alternates: { canonical: "/retention" },
};

type ScheduleRow = { record: string; period: string; removal: string };

const SCHEDULE: readonly ScheduleRow[] = [
  {
    record: "Applications: form answers, CV, internal notes, status history and audit entries about the applicant",
    period: `${APPLICANT_RETENTION_DAYS} days from submission, or earlier if an approved deletion request applies`,
    removal: "Automatic. Hidden at the deadline, then permanently deleted by the next maintenance run",
  },
  {
    record: "Automatic emails sent by the website, such as application confirmations, reviewer notices and administrator invitations",
    period: "30 days after sending, or 90 days if sending failed. Emails about an applicant are also deleted with the application",
    removal: "Automatic",
  },
  {
    record: "Anti-abuse records: a one-way code derived from an IP address and an attempt count",
    period: "Until the short time limit ends, typically 15 minutes",
    removal: "Automatic, at the next maintenance run",
  },
  {
    record: "Website analytics: daily totals with no personal information",
    period: `${ANALYTICS_RETENTION_DAYS} days`,
    removal: "Automatic",
  },
  {
    record: "Administrator accounts: name, email address, role, status and last sign-in time",
    period: "While the person holds a role. Accounts are disabled when they leave; the disabled record is kept so the audit history stays attributable",
    removal: "Manual, by a Super User. Unused invitations expire automatically",
  },
  {
    record: "Audit history of administrative actions not linked to an applicant",
    period: "2 years, as a security and accountability record",
    removal: "Automatic",
  },
  {
    record: "Team page profiles: name, role, team, photograph, biography and LinkedIn link",
    period: "While the person is a member. Hidden from the team page when they leave",
    removal: "Manual. Photograph and biography deleted on request",
  },
  {
    record: "Published reports, author names, source files, published versions and editorial milestones, such as a replaced source file or a restored version",
    period: "Kept as part of the society's archive",
    removal: "Manual. Authors can ask us to review how their name appears",
  },
  {
    record: "Automatic saves made while a report is being edited",
    period: "The latest 50 for each report",
    removal: "Automatic",
  },
  {
    record: "Background processing records for uploaded files, such as security scans and PDF conversion",
    period: "30 days after success, or 90 days after failure. The latest result for a report or application is kept for as long as we hold that report or application, because it shows whether the file is safe to open",
    removal: "Automatic",
  },
  {
    record: "Emails sent to our contact address",
    period: "As long as needed to deal with the message and any follow-up",
    removal: "Manual. The mailbox is reviewed every year",
  },
];

export default async function RetentionPage() {
  const contact = await getPublishedSiteContact();
  const email = <a href={`mailto:${contact.email}`}>{contact.email}</a>;
  return (
    <PolicyLayout
      eyebrow="Policies"
      title="Data retention policy"
      updated={`21 December 2026 · version ${CURRENT_APPLICATION_PRIVACY_VERSION}`}
      introduction={`This policy sets out how long M&A Watch keeps each type of information collected through this website and how it is deleted. Applications are kept for up to ${APPLICANT_RETENTION_DAYS} days from submission and then deleted automatically.`}
      sections={[
        {
          title: "Principles",
          content: <>
            <p>We keep personal information only for as long as we need it for the purpose it was collected for, and then delete it. Wherever possible, deletion is automatic rather than relying on someone remembering to do it.</p>
            <p>Each retention period is fixed when the information is collected. A later change to this policy does not extend the period for information we already hold.</p>
          </>,
        },
        {
          title: "Retention schedule",
          content: <>
            <p>The table lists each type of information the website holds, how long we keep it and how it is removed.</p>
            <div className="policy-table-wrap">
              <table className="policy-table">
                <caption>Automatic means the website deletes the information on schedule without anyone needing to act.</caption>
                <thead>
                  <tr><th scope="col">Information</th><th scope="col">How long we keep it</th><th scope="col">How it is removed</th></tr>
                </thead>
                <tbody>
                  {SCHEDULE.map((row) => (
                    <tr key={row.record}><th scope="row">{row.record}</th><td data-label="How long we keep it">{row.period}</td><td data-label="How it is removed">{row.removal}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>Paid training bookings are not open yet. We will add booking and payment records to this schedule before they open.</p>
          </>,
        },
        {
          title: "How applications are deleted",
          content: <>
            <p>Each application receives a fixed deletion deadline of {APPLICANT_RETENTION_DAYS} days after it is submitted. Recruitment decisions, such as an offer or a rejection, do not change the deadline.</p>
            <p>Every time the website reads or changes an application, it checks the deadline. Once the deadline has passed, the application disappears from lists and can no longer be opened, edited, exported or downloaded, even if the deletion itself is delayed.</p>
            <p>A scheduled maintenance process then deletes the private CV first, followed by the application, its notes, status history, audit entries about the applicant and any emails waiting to be sent about it. If a temporary fault interrupts this, the process safely tries again. The site owner is alerted if scheduled maintenance stops or a deletion fails, and the application form cannot open until automatic deletion has been set up and approved.</p>
          </>,
        },
        {
          title: "Deleting information early",
          content: <>
            <p>You can ask us to delete your information before the end of its retention period by emailing {email}. We may ask for enough information to confirm who you are.</p>
            <p>For applications, a Super User records the request on the website and the application is deleted by the next maintenance run. For other information, the person responsible deletes it by hand. We will confirm when deletion is complete, normally within one month.</p>
          </>,
        },
        {
          title: "Backups",
          content: <>
            <p>Our hosting provider keeps short-term recovery copies of the database. Any backup that contains personal information follows the same retention periods as the live website.</p>
            <p>If we ever restore from a backup, deletion deadlines are applied again before anyone can access the restored information, so expired applications are never brought back into use. Operational monitoring keeps only aggregate counts of maintenance runs and failures, with nothing that identifies an applicant.</p>
          </>,
        },
        {
          title: "Responsibilities and review",
          content: <>
            <p>The committee is responsible for this policy. Super Users disable administrator accounts and hide team profiles when members leave, and handle deletion requests.</p>
            <p>We review this policy, the audit history and the contact mailbox at least once a year, and whenever we change how we collect or use information.</p>
          </>,
        },
        {
          title: "Questions",
          content: <>
            <p>Send questions about this policy to {email}.</p>
            <p>To find out what we collect and why, read the <Link href="/privacy">privacy policy</Link>.</p>
          </>,
        },
      ]}
    />
  );
}
