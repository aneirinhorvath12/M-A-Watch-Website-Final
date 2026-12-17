"use client";

import { useEffect, useRef, useState } from "react";
import type { ContentsItem } from "@/lib/publications/contents";
import styles from "./publications.module.css";

export function ReportContents({ items, mobileOpen, setMobileOpen }: {
  items: ContentsItem[];
  mobileOpen: boolean;
  setMobileOpen: (show: boolean) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  // Render all links without JS. Once mounted, expand the branch being read.
  const [path, setPath] = useState<string[] | null>(null);
  const [expanded, setExpanded] = useState(new Map<string, boolean>());
  const current = path?.at(-1);
  const selected = useRef<string | null>(null);

  useEffect(() => {
    const targets: { node: HTMLElement; path: string[] }[] = [];
    function collect(entries: ContentsItem[], parents: string[]) {
      for (const item of entries) {
        const node = document.getElementById(item.id);
        const branch = [...parents, item.id];
        if (node) targets.push({ node, path: branch });
        collect(item.children, branch);
      }
    }
    collect(items, []);
    let frame = 0;
    let last: string | undefined | null = null;
    function update() {
      frame = 0;
      const offset = parseFloat(getComputedStyle(document.documentElement).fontSize) * 9;
      let branch: string[] = [];
      for (const target of targets) {
        if (target.node.getBoundingClientRect().top > offset) break;
        branch = target.path;
      }
      // Expanding the rail or focusing a nested link can move the page slightly.
      // Keep the chosen section active until the reader scrolls away from it.
      if (selected.current) {
        const choice = targets.find(t => t.node.id === selected.current);
        const top = choice?.node.getBoundingClientRect().top;
        if (choice && top !== undefined && top >= 0 && top <= offset * 2) {
          branch = choice.path;
        } else selected.current = null;
      }
      if (last === branch.at(-1)) return;
      last = branch.at(-1);
      setPath(branch);
      setExpanded((previous) => {
        const next = new Map(previous);
        for (const id of branch) if (next.get(id) === false) next.delete(id);
        return next;
      });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [items]);

  useEffect(() => {
    const rail = nav.current;
    const link = nav.current?.querySelector('[aria-current="location"]');
    if (!rail || !link || rail.scrollHeight <= rail.clientHeight) return;
    const bounds = rail.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      rail.scrollTop += rect.top - bounds.top - rail.clientHeight / 3;
    }
  }, [current]);

  function renderItems(entries: ContentsItem[], parents: string[] = []) {
    return (
      <ol>
        {entries.map((item) => {
          const open = expanded.get(item.id) ?? (path === null || path.includes(item.id));
          return (
            <li key={item.id}>
              <div className={styles.contentsRow}>
                <a href={`#${encodeURIComponent(item.id)}`}
                  onClick={event => {
                    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    const heading = document.getElementById(item.id);
                    if (!heading) return;
                    event.preventDefault();
                    if (location.hash !== event.currentTarget.hash) history.pushState(history.state, "", event.currentTarget.hash);
                    selected.current = item.id;
                    setMobileOpen(false);
                    setExpanded(previous => {
                      const next = new Map(previous);
                      for (const key of [...parents, item.id]) next.set(key, true);
                      return next;
                    });
                    heading.tabIndex = -1;
                    heading.focus({ preventScroll: true });
                    requestAnimationFrame(() => heading.scrollIntoView({ block: "start", behavior: "instant" }));
                  }}
                  aria-current={current === item.id ? "location" : undefined}>
                  {item.text}
                </a>
                {item.children.length && path !== null ? (
                  <button type="button" aria-expanded={open}
                    aria-label={`${open ? "Collapse" : "Expand"} ${item.text}`}
                    onClick={() => setExpanded((state) => new Map(state).set(item.id, !open))}>
                    <span aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {item.children.length && open ? renderItems(item.children, [...parents, item.id]) : null}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <nav ref={nav} className={styles.tableOfContents} aria-label="On this page"
      data-mobile-open={path === null || mobileOpen}>
      <p>On this page</p>
      {path !== null ? (
        <button type="button" className={styles.contentsToggle} aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(!mobileOpen)}>
          On this page <span aria-hidden="true" />
        </button>
      ) : null}
      {renderItems(items)}
    </nav>
  );
}
