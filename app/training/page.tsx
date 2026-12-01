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
    title: "Secure your place",
    body: "Watch this page and our channels for the next session date.",
  },
  {
    title: "Learn live",
    body: "Join the session and work through the material with the banker in real time.",
  },
  {
    title: "Make your case",
    body: "Contribute to the live case study: ask sharp questions and back your reasoning.",
  },
  {
    title: "Be selected",
    body: "The most impressive candidates may be selected to join the banker's firm.",
  },
];

export default function TrainingPage() {
  return (
    <main className="training-page">
      <PageIntro
        eyebrow="Training"
        title="Learn the deal from someone who closes them."
        tone="dark"
        aside={<span className="status-pill"><span aria-hidden="true" /> Next session: date to be announced</span>}
      >
        <p>
          M&amp;A Watch runs a dedicated live training session led by a practising investment banker. It is a chance
          to see how real transactions are run, test yourself on a live case and put your thinking in front of a
          professional.
        </p>
      </PageIntro>

      <section className="training-overview section-pad" aria-labelledby="training-session-title">
        <div className="site-shell training-overview__grid">
          <p className="section-index">01 / The session</p>
          <div>
            <h2 id="training-session-title">A live session with a practising investment banker.</h2>
            <p>
              This is a working session, not a pre-recorded lecture. The banker walks through how a transaction is put
              together, from the first strategic question to the final negotiation, and works through it with you in
              real time.
            </p>
            <p>
              You will hear how live deals are run, ask the questions textbooks leave out and see the standard of
              thinking expected on a deal team.
            </p>
          </div>
        </div>
      </section>

      <section className="training-topics section-pad" aria-labelledby="training-topics-title">
        <div className="site-shell">
          <p className="section-index">02 / What we cover</p>
          <h2 id="training-topics-title">Built around how deals are really done.</h2>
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
            <h2 id="training-selection-title">Stand out, and you could be selected to join the firm.</h2>
            <p>
              The banker leading the session will be looking at how participants think, question and communicate. The
              most impressive candidates may be selected to join the banker&apos;s firm.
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
          <h2>Be in the room for the next session.</h2>
          <Link className="button button--light" href="/apply">Apply to join M&amp;A Watch <span aria-hidden="true">→</span></Link>
        </div>
      </section>
    </main>
  );
}
