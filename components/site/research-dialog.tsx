"use client";

import { ArrowUpRight, Search, X } from "lucide-react";
import { Byline } from "./profile-link";
import { coverThumbnail } from "@/lib/cover-thumbnail";
import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Story } from "@/lib/publications/front-page";
import styles from "./research.module.css";

export function Sheet({ label, children, close }: { label: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog className={styles.sheet} ref={ref} aria-label={label}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        // A preview can be opened inside search. Dismiss just the top sheet.
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) close(); }}>
      <div>
        <button className={styles.close} aria-label="Close" type="button" onClick={close}><X size={20} /></button>
        {children}
      </div>
    </dialog>, document.body,
  );
}

export function Art({ story, eager = false }: { story: Story; eager?: boolean }) {
  return story.cover ? (
    <img src={coverThumbnail(story.cover.src)} width={story.cover.width} height={story.cover.height}
      alt={story.cover.alt} decoding="async" loading={eager ? "eager" : "lazy"}
      style={{ objectPosition: `50% ${story.position}%` }} />
  ) : <span className={styles.noArt}>M&amp;A Watch</span>;
}

type Intro = { text: string; authors: string[]; profiles?: (string | null)[] };

function QuickRead({ story, close, fromProfile }: { story: Story; close: () => void; fromProfile?: boolean }) {
  const [intro, setIntro] = useState<Intro>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/research?report=" + encodeURIComponent(story.href), { signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<Intro> : null)
      .then(data => { if (!controller.signal.aborted) setIntro(data ?? { text: "", authors: [] }); })
      .catch(() => { if (!controller.signal.aborted) setIntro({ text: "", authors: [] }); });
    return () => controller.abort();
  }, [story.href]);
  return (
    <Sheet label={story.title} close={close}>
      <article className={styles.quick}>
        {story.cover && <div className={styles.quickArt}><Art story={story} eager /></div>}
        <div className={styles.quickCopy}>
          <div className={styles.kicker}>{story.tag} · {new Date(story.date).toLocaleDateString("en-GB", {
            day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
          })}</div>
          <h2>{story.title}</h2>
          {story.deck && <p>{story.deck}</p>}
          {story.facts && <dl>{story.facts.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}</dl>}
          {story.takeaway ? <p className={styles.takeaway}>{story.takeaway}</p> :
            <p aria-live="polite">{intro ? intro.text : "Loading preview…"}</p>}
          {intro?.authors.length ? <p className={styles.byline}>By <Byline names={intro.authors} profiles={fromProfile ? undefined : intro.profiles} /></p> : null}
        </div>
        <div className={styles.quickAction}>
          <a href={story.href}>Read full report <ArrowUpRight size={18} aria-hidden /></a>
        </div>
      </article>
    </Sheet>
  );
}

export function ResearchLink({ story, className, children, label, fromProfile }: {
  fromProfile?: boolean;
  story: Story; className?: string; children: ReactNode; label?: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <a href={story.href} className={className} aria-label={label} aria-haspopup="dialog"
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        setOpen(true);
      }}>{children}</a>
    {open && <QuickRead fromProfile={fromProfile} story={story} close={() => setOpen(false)} />}
  </>;
}

export function ResearchTile({ story }: { story: Story }) {
  return (
    <ResearchLink story={story} className={styles.tile}>
      <div><Art story={story} /></div>
      <span>{story.sector}</span>
      <h3>{story.title}</h3>
    </ResearchLink>
  );
}

type Result = { story: Story; terms: string };

export function ResearchSearch({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Result[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/research", { signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<Result[]> : null)
      .then(data => { if (!controller.signal.aborted) setItems(data); })
      .catch(() => { if (!controller.signal.aborted) setItems(null); });
    return () => controller.abort();
  }, []);
  const words = query.trim().toLowerCase().split(/\s+/);
  const matches = items?.filter(({ story, terms }) => {
    const text = [story.title, story.deck, story.sector, story.tag, terms].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
  return (
    <Sheet label="Search research" close={close}>
      <div className={styles.searchBar}>
        <Search size={24} aria-hidden />
        <input type="search" placeholder="Search deals, sectors or authors" aria-label="Search research"
          value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      <div className={styles.results}>
        {items === null ? <a href="/reports">Open the research archive</a> :
          !matches ? <p>Loading research…</p> : !matches.length ? <p>No matches. Try a company or author.</p> :
          matches.map(({ story }) => <ResearchLink story={story} key={story.href} label={story.title}>
            <span><Art story={story} /></span>
            <span>{story.title}<small>{story.sector} · {story.tag}</small></span>
          </ResearchLink>)}
      </div>
    </Sheet>
  );
}
