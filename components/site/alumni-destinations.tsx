import { ALUMNI_SECTORS, type AlumniDestination } from "@/lib/alumni-destinations";

export function AlumniDestinations({ destinations }: { destinations: readonly AlumniDestination[] }) {
  if (destinations.length === 0) return null;
  const groups = ALUMNI_SECTORS.map((sector) => ({
    sector,
    firms: destinations.filter((destination) => destination.sector === sector).map((d) => d.firm),
  })).filter((group) => group.firms.length > 0);

  return (
    <section className="alumni section-pad" aria-labelledby="alumni-title">
      <div className="site-shell">
        <div className="alumni__header">
          <p className="section-index">Alumni</p>
          <div>
            <h2 id="alumni-title">Where our alumni have gone</h2>
            <p>Former members have joined these firms after M&amp;A Watch.</p>
          </div>
        </div>
        <div className="alumni__groups">
          {groups.map((group) => (
            <div className="alumni__group" key={group.sector}>
              <h3>
                {group.sector}
                <span>{group.firms.length}</span>
              </h3>
              <ul className="alumni__firms">
                {group.firms.map((firm) => (
                  <li key={firm}>{firm}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="alumni__note">
          Firms are named only to show where former members work. M&amp;A Watch is not
          affiliated with, sponsored by or endorsed by any of them, and their names and
          trademarks belong to their owners.
        </p>
      </div>
    </section>
  );
}
