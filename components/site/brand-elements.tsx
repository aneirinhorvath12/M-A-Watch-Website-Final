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

export const WAYS_OF_WORKING = [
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

/** Oversized wordmark that anchors the footer. */
export function FooterWordmark() {
  return (
    <div className="footer-wordmark" aria-hidden="true">
      M&amp;A Watch
    </div>
  );
}
