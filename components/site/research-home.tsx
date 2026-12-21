"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import type { HomepageEditorialContent } from "@/lib/site-content";
import type { Story } from "@/lib/publications/front-page";
import { Art, ResearchLink, ResearchTile } from "./research-dialog";
import styles from "./research.module.css";

export function ResearchHome({ stories, leads, latest, featuredLabel, sectors, total }: {
  stories: Story[];
  sectors: string[];
  total: number;
  leads: Story[];
  latest: HomepageEditorialContent["latest"];
  featuredLabel: string;
}) {
  const [index, select] = useState(0);
  const [catalogue, setCatalogue] = useState<Story[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sector, setSector] = useState("");
  const [limit, setLimit] = useState(4);
  const start = useRef<{ x: number; y: number } | null>(null);
  const active = leads[index] ?? leads[0];
  const cards = (catalogue ?? stories).filter(story => !sector || story.sector === sector);
  const count = catalogue || stories.length === total ? cards.length : total;
  const step = (delta: number) => select((index + delta + leads.length) % leads.length);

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
    <>
      {active && <section className={styles.hero} aria-label={featuredLabel} aria-roledescription="carousel"
        onKeyDown={event => {
          if (event.target instanceof Element && event.target.closest("dialog")) return;
          if (event.key === "ArrowRight") step(1);
          if (event.key === "ArrowLeft") step(-1);
        }}
        onTouchStart={event => {
          const touch = event.touches[0];
          start.current = event.touches.length === 1 && !(event.target as Element).closest("dialog")
            ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={event => {
          if (!start.current) return;
          const dx = event.changedTouches[0].clientX - start.current.x;
          const dy = event.changedTouches[0].clientY - start.current.y;
          if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.5)) step(dx < 0 ? 1 : -1);
          start.current = null;
        }}>
        <div className={styles.backdrop}
          style={{ backgroundImage: `linear-gradient(105deg, ${active.colours[0]} 5%, ${active.colours[1]} 65%)` }}>
          <div className={styles.art}><Art story={active} /></div>
        </div>
        <div className={styles.lead}>
          <div aria-live="polite" aria-atomic="true" className={styles.copy}>
            {leads.map(story => (
              <div key={story.href} className={story === active ? undefined : styles.inactive}>
                <p className={styles.kicker}>{{ strategic: "Finance", legal: "Law", markets: "Markets" }[story.type]}</p>
                <h2 data-long={story.title.length > 54}>{story.title}</h2>
                {story.deck && <p className={styles.deck}>{story.deck}</p>}
                <ResearchLink story={story} className={styles.read}>Read analysis</ResearchLink>
              </div>
            ))}
          </div>
          {leads.length > 1 && <div className={styles.controls}>
            <button aria-label="Previous feature" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
            <button aria-label="Next feature" onClick={() => step(1)}><ChevronRight size={18} /></button>
            <div role="group" aria-label="Choose a feature">
              {leads.map((s, i) => <button key={s.href} aria-label={`Show ${s.title}`}
                aria-current={s === active} onClick={() => select(i)} />)}
            </div>
          </div>}
        </div>
      </section>}
      {(stories.length > 1 || !active) && <section className={styles.more} aria-label={latest.title} id="research">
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
      </section>}
    </>
  );
}
