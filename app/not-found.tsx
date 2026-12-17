import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-page__number" aria-hidden="true">404</div>
      <div className="site-shell not-found-page__content">
        <p className="eyebrow eyebrow--light">Page not found</p>
        <h1>We couldn&apos;t find that page</h1>
        <p>
          It may have been moved or removed. You can go back to the homepage or
          browse our reports.
        </p>
        <div className="button-row">
          <Link className="button button--light" href="/">Return home <span aria-hidden="true">→</span></Link>
          <Link className="text-link text-link--light" href="/reports/strategic">Browse reports <span aria-hidden="true">↗</span></Link>
        </div>
      </div>
    </main>
  );
}
