import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site/page-intro";

export const metadata: Metadata = {
  title: "Investment banking training",
  description:
    "Paid investment banking training run by a former M&A Watch member who now works as an investment banker. The participants who impress him most may be offered an insight day at his firm.",
  alternates: { canonical: "/training" },
  openGraph: {
    title: "Investment banking training | M&A Watch",
    description:
      "Investment banking training from a former M&A Watch member, with the chance of an insight day at his firm.",
    type: "website",
    url: "/training",
  },
};

/**
 * Booking details. While these are null the page shows the price as "to be
 * confirmed" and the buy buttons are visible but cannot be clicked.
 * - price: the price as it should appear on the page, for example "£150".
 * - checkoutUrl: the payment page the buy buttons open, for example a Stripe
 *   Payment Link. Setting it turns the buttons on.
 * When the price and dates are set, also update "Price and dates" in
 * BEFORE_YOU_BOOK below.
 */
const TRAINING_BOOKING: { price: string | null; checkoutUrl: string | null } = {
  price: null,
  checkoutUrl: null,
};

const TOPICS = [
  {
    title: "Accounting",
    body: "How the income statement, balance sheet and cash flow statement work and how they link together.",
  },
  {
    title: "Valuation",
    body: "The main ways banks value a company, including comparable companies, precedent transactions and DCF.",
  },
  {
    title: "Financial modelling",
    body: "Building a model to forecast a company's performance and test how changes in assumptions affect it.",
  },
  {
    title: "Mergers and acquisitions",
    body: "How deals are structured and financed, and how to judge whether a deal makes sense for the buyer.",
  },
];

const BEFORE_YOU_BOOK = [
  {
    title: "Who runs it",
    body: "An investment banker who used to be a member of M&A Watch. He runs and charges for the training, and M&A Watch receives a share of each fee.",
  },
  {
    title: "Who can take part",
    body: "You don't need to be a member of M&A Watch, and buying the training does not make you one.",
  },
  {
    title: "Price and dates",
    body: "These have not been set yet. We will publish them on this page when bookings open.",
  },
];

const priceLabel = TRAINING_BOOKING.price ?? "To be confirmed";

/** Buy button. Shown as a placeholder that cannot be clicked until a checkout link is set. */
function BuyTrainingButton() {
  if (TRAINING_BOOKING.checkoutUrl) {
    return (
      <a className="button button--light training-buy" href={TRAINING_BOOKING.checkoutUrl} rel="noopener noreferrer">
        Buy the training <span aria-hidden="true">→</span>
      </a>
    );
  }
  return (
    <button className="button button--light training-buy" type="button" disabled>
      Buy the training <span aria-hidden="true">→</span>
    </button>
  );
}

export default function TrainingPage() {
  return (
    <main className="training-page">
      <PageIntro eyebrow="Training" title="Investment banking training" tone="dark">
        <p>
          Training in the core skills of investment banking, run by a former M&amp;A Watch member who now works as an
          investment banker. The participants who impress him most may be offered an exclusive insight day at his
          firm.
        </p>
        <div className="training-purchase">
          <BuyTrainingButton />
          <p className="training-purchase__price">Price: {priceLabel}</p>
        </div>
      </PageIntro>

      <section className="training-overview section-pad" aria-labelledby="training-offer-title">
        <div className="site-shell training-overview__grid">
          <p className="section-index">01 / Why take it</p>
          <div>
            <h2 id="training-offer-title">An insight day at the banker&apos;s firm</h2>
            <p>
              The banker will be looking out for strong candidates during the training. The participants who impress
              him most may be offered an exclusive insight day at his firm. An insight day lets you see how the firm
              works and meet the people there, and it could lead to a referral.
            </p>
            <p>
              Whether or not you are offered one, you learn the technical skills that banks expect from new analysts,
              from someone who works in the industry.
            </p>
            <p className="training-note">
              Insight days are offered at the banker&apos;s and the firm&apos;s discretion. Buying the training does
              not guarantee an insight day, a referral or a role.
            </p>
          </div>
        </div>
      </section>

      <section className="training-topics section-pad" aria-labelledby="training-topics-title">
        <div className="site-shell">
          <p className="section-index">02 / Topics</p>
          <h2 id="training-topics-title">What the training covers</h2>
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
          <p className="training-topics__note">The full content will be confirmed when bookings open.</p>
        </div>
      </section>

      <section className="training-selection section-pad" aria-labelledby="training-booking-title">
        <div className="site-shell training-selection__grid">
          <div>
            <p className="section-index">03 / Booking</p>
            <h2 id="training-booking-title">Before you book</h2>
            <p>
              The training is separate from joining M&amp;A Watch. If you would like to write reports with us, you
              apply separately.
            </p>
            <Link className="text-link" href="/apply">How to join M&amp;A Watch <span aria-hidden="true">→</span></Link>
          </div>
          <ul className="training-facts">
            {BEFORE_YOU_BOOK.map((item) => (
              <li key={item.title}>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="inline-cta">
        <div className="site-shell inline-cta__grid">
          <p className="eyebrow eyebrow--light">Price: {priceLabel}</p>
          <h2>Book the training</h2>
          <BuyTrainingButton />
        </div>
      </section>
    </main>
  );
}
