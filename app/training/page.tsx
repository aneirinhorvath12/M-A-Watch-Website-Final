import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site/page-intro";

export const metadata: Metadata = {
  title: "Training",
  description:
    "A dedicated live training session with a practising investment banker. The most impressive candidates may be selected to join the banker's firm.",
  alternates: { canonical: "/training" },
  openGraph: {
    title: "Training | M&A Watch",
    description: "Live training with a practising investment banker, and a route to their firm for the strongest candidates.",
    type: "website",
    url: "/training",
  },
};

const TOPICS = [
  {
    title: "The deal process",
    body: "How a buy-side or sell-side mandate runs from origination and due diligence through bids, negotiation and close.",
  },
  {
    title: "Valuation in practice",
    body: "Trading comparables, precedent transactions and DCF, and how bankers judge which numbers to trust.",
  },
  {
    title: "The strategic case",
    body: "Synergies, accretion and dilution, and how a board decides whether a transaction is worth doing.",
  },
  {
    title: "Live case study",
    body: "Work through a real transaction with the banker, defend your view and take questions from the room.",
  },
];

const STEPS = [
  {
    title: "Look out for the date",
    body: "We will announce the next session on this page and on our social media.",
  },
  {
    title: "Attend the session",
    body: "Join the session and work through the material with the banker.",
  },
  {
    title: "Take part in the case study",
    body: "Ask questions and explain your reasoning during the live case study.",
  },
  {
    title: "Selection",
    body: "The most impressive candidates may be selected to join the banker's firm.",
  },
];

export default function TrainingPage() {
  return (
    <main className="training-page">
      <PageIntro
        eyebrow="Training"
        title="Live training with an investment banker"
        tone="dark"
        aside={<span className="status-pill"><span aria-hidden="true" /> Next session: date to be announced</span>}
      >
        <p>
          M&amp;A Watch runs a live training session led by a practising investment banker. You will learn how
          transactions are run and work through a case study with them.
        </p>
      </PageIntro>

      <section className="training-overview section-pad" aria-labelledby="training-session-title">
        <div className="site-shell training-overview__grid">
          <p className="section-index">01 / The session</p>
          <div>
            <h2 id="training-session-title">What the session involves</h2>
            <p>
              The session is live and interactive. The banker explains how a transaction comes together, from the
              first strategic discussions to the final negotiation, and you work through each stage with them.
            </p>
            <p>
              You can ask questions throughout, and you will get a clear idea of the standard expected of analysts on
              a deal team.
            </p>
          </div>
        </div>
      </section>

      <section className="training-topics section-pad" aria-labelledby="training-topics-title">
        <div className="site-shell">
          <p className="section-index">02 / Topics</p>
          <h2 id="training-topics-title">What the session covers</h2>
          <ul className="training-topics__grid">
            {TOPICS.map((topic, index) => (
              <li className="training-topics__card" key={topic.title}>
                <span className="training-topics__number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3>{topic.title}</h3>
                <p>{topic.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="training-selection section-pad" aria-labelledby="training-selection-title">
        <div className="site-shell training-selection__grid">
          <div>
            <p className="section-index">03 / Selection</p>
            <h2 id="training-selection-title">How selection works</h2>
            <p>
              The banker will pay attention to how participants work through problems, the questions they ask and how
              they explain their reasoning. The most impressive candidates may be selected to join the banker&apos;s
              firm.
            </p>
            <p className="training-selection__note">
              Selection is made by the firm at its discretion. Taking part does not guarantee an offer or a role.
            </p>
          </div>
          <ol className="training-steps">
            {STEPS.map((step) => (
              <li key={step.title}>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="inline-cta">
        <div className="site-shell inline-cta__grid">
          <p className="eyebrow eyebrow--light">Next session: date to be announced</p>
          <h2>Interested in the next session?</h2>
          <Link className="button button--light" href="/apply">Apply to join M&amp;A Watch <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}
