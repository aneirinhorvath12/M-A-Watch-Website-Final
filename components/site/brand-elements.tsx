import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The two-tone blue wave from the brand guidelines' title slides. Purely
 * decorative; content placed in `children` sits on the flat band beneath it.
 */
export function BrandWave({ children }: { children?: ReactNode }) {
  return (
    <div className="brand-wave">
      <svg
        className="brand-wave__curve"
        viewBox="0 0 1440 180"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path className="brand-wave__back" d="M0 180V168C520 166 1010 128 1440 0V180Z" />
        <path className="brand-wave__front" d="M0 180V176C540 176 1060 150 1440 30V180Z" />
      </svg>
      {children ? <div className="brand-wave__band">{children}</div> : null}
    </div>
  );
}

const WAYS_OF_WORKING = [
  {
    title: "In teams",
    body: "Each report is written by a team of analysts working on one deal together.",
  },
  {
    title: "To a deadline",
    body: "Teams work to a tight schedule, so members learn to split up the work, manage their time and rely on each other.",
  },
  {
    title: "For readers",
    body: "We publish online, so we write for anyone following the deal and aim to make every report clear and engaging to read.",
  },
];

/** How M&A Watch teams produce their reports. */
export function HowWeWork() {
  return (
    <section className="brand-values section-pad" aria-labelledby="brand-values-title">
      <div className="site-shell">
        <div className="brand-values__heading">
          <p className="section-index">How we work</p>
          <h2 id="brand-values-title" className="brand-values__title">
            Every report is a team project
          </h2>
        </div>
        <ul className="brand-values__grid">
          {WAYS_OF_WORKING.map((item) => (
            <li className="brand-values__card" key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * A slow ticker of the latest published reports across the wave band. Each
 * title links to its report; the loop pauses while hovered or focused, and is
 * static (scrollable) when reduced motion is requested. The second copy only
 * exists to make the loop seamless, so it is hidden from assistive technology
 * and removed from the tab order.
 */
/** How many of the newest reports the home page ticker shows. */
export const DEAL_TICKER_LIMIT = 8;

export function DealTicker({
  items,
}: {
  items: readonly { title: string; href: string }[];
}) {
  if (!items.length) return null;
  const sequence = (copy: number) =>
    items.map((item, index) => (
      <li key={`${copy}-${index}`}>
        <span className="deal-ticker__mark" aria-hidden="true" />
        <Link href={item.href} tabIndex={copy ? -1 : undefined}>
          {item.title}
        </Link>
      </li>
    ));
  return (
    <nav className="deal-ticker" aria-label="Latest reports">
      <div className="deal-ticker__track">
        <ul className="deal-ticker__list">{sequence(0)}</ul>
        <ul className="deal-ticker__list deal-ticker__list--copy" aria-hidden="true">
          {sequence(1)}
        </ul>
      </div>
    </nav>
  );
}

/** Oversized wordmark that anchors the footer. */
export function FooterWordmark() {
  return (
    <div className="footer-wordmark" aria-hidden="true">
      M&amp;A Watch
    </div>
  );
}
