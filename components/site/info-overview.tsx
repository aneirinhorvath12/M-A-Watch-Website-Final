import Link from "next/link";

const MISSION = [
  "Help students meet and work with other capable people",
  "Give members experience of working in a team to a tight deadline, much like a real workplace",
  "Publish clear, engaging writing on deals for anyone who wants to follow them",
  "Over time, build an alumni network that members can turn to for advice and referrals",
];

const SERVICES = [
  {
    title: "Financial Reports",
    body: "We analyse today’s most significant deals as they unfold, looking at the strategy, valuation and risk behind each one. Analysts carry out their own valuations and take on leadership roles within their team.",
    href: "/reports/strategic",
    linkLabel: "Explore Strategic Deal Reports",
  },
  {
    title: "Global Markets Newsletter and Reports",
    body: "Our Global Markets Newsletter and Reports give student perspectives on macro themes, asset classes and the market conditions surrounding corporate activity.",
    href: "/markets",
    linkLabel: "Explore Markets",
  },
  {
    title: "Legal Reports",
    body: "Our Legal Reports analyse M&A and Strategic Investments through their legal challenges, breaking down how sector-specific regulation impacts commercial risk allocation. Legal Analysts are able to break down significant transactions and analyse how statutory and jurisprudential developments influence both clients and commercial lawyers.",
    href: "/reports/legal",
    linkLabel: "Explore Legal Reports",
  },
];

/** "About" copy carried over from the previous M&A Watch website. */
export function InfoOverview() {
  return (
    <section className="info-overview section-pad" aria-labelledby="info-overview-title">
      <div className="site-shell">
        <div className="info-overview__intro">
          <p className="section-index">Overview</p>
          <div className="info-overview__copy">
            <h2 id="info-overview-title">Who we are</h2>
            <p>
              M&amp;A Watch is a student-founded and student-led organisation dedicated to bridging the gap between
              academic study and real-world dealmaking. Our mission is to provide university students with hands-on
              exposure to high finance and corporate law by producing high-quality, research-driven reports on some of
              the most significant events across markets.
            </p>
            <p>
              We analyse deals through a multidisciplinary lens, combining corporate strategy, financial markets, and
              legal frameworks, to better understand the drivers behind successful and unsuccessful transactions. Over
              time, we aim to build a comprehensive and accessible database of financial and legal activity, offering
              valuable insights into valuation, deal structuring, regulatory considerations, and post-merger outcomes.
            </p>
          </div>
        </div>

        <section className="info-overview__block" aria-labelledby="info-mission-title">
          <h2 id="info-mission-title">Our mission</h2>
          <ol className="info-overview__cards">
            {MISSION.map((item, index) => (
              <li className="info-overview__card" key={item}>
                <span className="training-topics__number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <p className="info-overview__mission">{item}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="info-overview__block" aria-labelledby="info-services-title">
          <h2 id="info-services-title">What we do</h2>
          <ul className="info-overview__cards info-overview__cards--three">
            {SERVICES.map((service) => (
              <li className="info-overview__card" key={service.title}>
                <h3>{service.title}</h3>
                <p>{service.body}</p>
                <Link className="text-link info-overview__link" href={service.href}>
                  {service.linkLabel} <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}
