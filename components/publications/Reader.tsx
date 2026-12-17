"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, Link2, Minus, Plus, Printer, Search, X } from "lucide-react";
import type { ContentsItem } from "@/lib/publications/contents";
import { ReportContents } from "./ReportContents";
import styles from "./reader.module.css";

type Match = { node: HTMLElement; excerpt: string };
export function Reader({ items, facts, children }: {
  items: ContentsItem[];
  facts: ReactNode;
  children: ReactNode;
}) {
  const article = useRef<HTMLElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLElement>(null);
  const settings = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const [scale, setScale] = useState(100);
  const [serif, setSerif] = useState(false);
  const [focus, setFocus] = useState(false);
  const [menu, setMenu] = useState<"contents" | "settings" | null>(null);
  const open = menu === "settings";
  const anchor = useRef<{ node: HTMLElement; top: number } | null>(null);

  // Preserve the passage in view when text or column width changes.
  function rememberPassage() {
    const node = Array.from(article.current!.querySelectorAll<HTMLElement>(":scope > div > *"))
      .find(block => block.getBoundingClientRect().bottom > 65);
    if (node && node.getBoundingClientRect().top < innerHeight) {
      anchor.current = { node, top: node.getBoundingClientRect().top };
    }
  }
  useLayoutEffect(() => {
    if (!anchor.current) return;
    const { node, top } = anchor.current;
    anchor.current = null;
    const restore = () => {
      const delta = node.getBoundingClientRect().top - top;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
    };
    restore();
    // Recheck after the browser has finished reflowing the new text.
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [scale, serif, focus]);
  const [message, setMessage] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);

  useEffect(() => {
    const body = article.current!;
    let frame = 0;
    function measure() {
      frame = 0;
      const { top, height } = body.getBoundingClientRect();
      const fraction = (80 - top) / Math.max(1, height - innerHeight + 80);
      if (progress.current) progress.current.style.transform = "scaleX(" + Math.min(1, Math.max(0, fraction)) + ")";
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    function outside(e: Event) {
      if (!tools.current?.contains(e.target as Node)) setMenu(null);
    }
    function key(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setMenu(null);
      if (menu === "contents") tools.current?.querySelector<HTMLButtonElement>("nav > button")?.focus();
      else settings.current?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);

  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(""), 2500);
    return () => clearTimeout(id);
  }, [message]);

  async function copy() {
    setMenu(null);
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      setMessage("Link copied");
    } catch {
      setMessage("Copy the URL from your address bar");
    }
  }

  function find(value: string) {
    const term = value.toLowerCase().trim();
    if (!term) return setMatches(null);
    const found: Match[] = [];
    for (const node of article.current!.querySelectorAll<HTMLElement>("h2,h3,h4,p,li,blockquote,figcaption,td,th")) {
      const text = node.textContent ?? "";
      const index = text.toLowerCase().indexOf(term);
      if (index === -1) continue;
      const start = Math.max(index - 48, 0);
      const end = index + term.length + 85;
      found.push({ node, excerpt: (start ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "") });
    }
    setMatches(found);
  }

  return (
    <div className={styles.layout} data-focus={focus} data-facts={Boolean(facts)} data-serif={serif}
      style={{ "--reader-scale": scale / 100 } as CSSProperties}>
      <div className={styles.progress} aria-hidden ref={progress} />
      <aside ref={tools} className={styles.rail} aria-label="Report navigation">
        {items.length > 0 && <ReportContents items={items} mobileOpen={menu === "contents"}
          setMobileOpen={show => setMenu(show ? "contents" : null)} />}
        <div className={styles.tools}>
          <button ref={settings} type="button" title="Reading settings" aria-label="Reading settings"
            aria-expanded={open} onClick={() => setMenu(open ? null : "settings")}>Aa</button>
          <button type="button" title="Search this report" aria-label="Search this report" onClick={() => {
            setMenu(null);
            search.current?.showModal();
            search.current?.querySelector("input")?.focus();
          }}><Search size={18} /></button>
          <button type="button" title="Copy report link" aria-label="Copy report link" onClick={copy}>
            {message === "Link copied" ? <Check size={18} /> : <Link2 size={19} />}
          </button>
          <button type="button" title="Print or save PDF" aria-label="Print or save PDF"
            onClick={() => { setMenu(null); window.print(); }}><Printer size={18} /></button>
        </div>
        {open && <div className={styles.options}>
          <div>
            <button type="button" aria-label="Decrease text size" disabled={scale <= 80} onClick={() => { rememberPassage(); setScale(scale - 10); }}><Minus size={17} /></button>
            <output>{scale}%</output>
            <button type="button" aria-label="Increase text size" disabled={scale >= 160} onClick={() => { rememberPassage(); setScale(scale + 10); }}><Plus size={17} /></button>
          </div>
          <label>Serif text<input type="checkbox" checked={serif} onChange={e => { rememberPassage(); setSerif(e.target.checked); }} /></label>
          <label>Focus mode<input type="checkbox" checked={focus} onChange={e => { rememberPassage(); setFocus(e.target.checked); }} /></label>
        </div>}
      </aside>
      {facts}
      <article ref={article} className={styles.story}>{children}</article>
      {message && <div role="status" className={styles.toast}>{message}</div>}
      <dialog ref={search} className={styles.find} aria-label="Search this report"
        onClick={e => { if (e.target === e.currentTarget) search.current?.close(); }}>
        <div>
          <div className={styles.findBar}>
            <Search size={20} />
            <input type="search" placeholder="Search this report" aria-label="Search this report" onChange={e => find(e.target.value)} />
            <button type="button" aria-label="Close search" onClick={() => search.current?.close()}><X size={20} /></button>
          </div>
          {matches && <p role="status">{matches.length} matching {matches.length === 1 ? "passage" : "passages"}</p>}
          {matches?.map(({node, excerpt}, index) =>
            <button type="button" key={index} onClick={() => {
              search.current?.close();
              node.tabIndex = -1;
              node.focus({ preventScroll: true });
              node.scrollIntoView({ block: "center", behavior: "instant" });
            }}>{excerpt}</button>)}
        </div>
      </dialog>
    </div>
  );
}
