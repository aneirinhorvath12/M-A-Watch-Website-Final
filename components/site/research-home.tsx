"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { HomepageEditorialContent } from "@/lib/site-content";
import type { Story } from "@/lib/publications/front-page";
import { ResearchTile } from "./research-dialog";
import styles from "./research.module.css";

export function ResearchHome({ stories, latest, sectors, total }: {
  stories: Story[];
  sectors: string[];
  total: number;
  latest: HomepageEditorialContent["latest"];
}) {
  const [catalogue, setCatalogue] = useState<Story[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sector, setSector] = useState("");
  const [limit, setLimit] = useState(4);
  const cards = (catalogue ?? stories).filter(story => !sector || story.sector === sector);
  const count = catalogue || stories.length === total ? cards.length : total;

  // The first four cards are in the HTML. Load the complete public list only
  // if the reader needs it, and reuse it for later filters and pages.
  async function browse(nextSector: string, nextLimit: number) {
    if (!catalogue && total > stories.length) {
      setLoading(true);
      setFailed(false);
      try {
        const response = await fetch("/api/research");
        if (!response.ok) throw new Error();
        const results: { story: Story }[] = await response.json();
        setCatalogue(results.map(item => item.story));
      } catch {
        setFailed(true);
        return;
      } finally {
        setLoading(false);
      }
    }
    setSector(nextSector);
    setLimit(nextLimit);
  }
  return (
    <section className={styles.more} aria-label={latest.title} id="research">
      <p className={styles.kicker}>{latest.eyebrow}</p>
      <div className={styles.row}>
        <h2>{sector ? "Research" : latest.title}</h2>
        <label>
          <select aria-label="Filter by sector" value={sector} disabled={loading}
            onChange={event => void browse(event.target.value, 4)}>
            <option value="">All sectors</option>
            {sectors.map(name => <option key={name}>{name}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden />
        </label>
      </div>
      <div className={styles.cards}>
        {cards.slice(0,limit).map(story => (
          <ResearchTile key={story.href} story={story} />
        ))}
      </div>
      <div className={styles.browse}>
        {count > limit && <button disabled={loading} onClick={() => void browse(sector, limit + 8)}>
          {loading ? "Loading…" : "Show more"}
        </button>}
        {failed && <span role="alert">Couldn’t load more reports. Try again or browse all reports.</span>}
        <a href={latest.ctaHref}>{latest.ctaLabel}</a>
      </div>
    </section>
  );
}
