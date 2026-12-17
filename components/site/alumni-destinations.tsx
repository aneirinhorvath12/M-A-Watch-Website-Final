"use client";

import { useEffect, useRef } from "react";
import type { AlumniDestination, AlumniSector } from "@/lib/alumni-destinations";

const SECTORS: readonly AlumniSector[] = ["Investment banking", "Law"];
const MIN_NAME_CELLS = 20;
const CODE_CELLS = 3;
const FLAP_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ&.";
const FLAP_INTERVAL_MS = 45;

/**
 * Alumni destinations as a departures board. Firm names are plain text in a
 * system monospace face: never add a firm's logo, colours or lettering.
 */
export function AlumniDestinations({ destinations }: { destinations: readonly AlumniDestination[] }) {
  const boardsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = boardsRef.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timers = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          entry.target.querySelectorAll<HTMLElement>("[data-row]").forEach((row, rowIndex) => {
            row.querySelectorAll<HTMLElement>("[data-flap]").forEach((cell, column) => {
              const final = cell.dataset.flap ?? "";
              if (final === " ") return;
              let flips = 4 + rowIndex * 2 + column;
              const timer = window.setInterval(() => {
                flips -= 1;
                if (flips <= 0) {
                  cell.textContent = final;
                  window.clearInterval(timer);
                  timers.delete(timer);
                } else {
                  cell.textContent = FLAP_GLYPHS[Math.floor(Math.random() * FLAP_GLYPHS.length)];
                }
              }, FLAP_INTERVAL_MS);
              timers.add(timer);
            });
          });
        }
      },
      { threshold: 0.25 },
    );
    root.querySelectorAll("[data-board]").forEach((board) => observer.observe(board));
    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearInterval(timer));
    };
  }, []);

  if (destinations.length === 0) return null;
  const nameCells = Math.max(MIN_NAME_CELLS, ...destinations.map((d) => d.firm.length));
  const columns = nameCells + 1 + CODE_CELLS;
  const groups = SECTORS.map((sector) => ({
    sector,
    rows: destinations.filter((destination) => destination.sector === sector),
  })).filter((group) => group.rows.length > 0);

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
        <div className="alumni__boards" ref={boardsRef}>
          {groups.map((group) => (
            <div className="flap-board" data-board key={group.sector}>
              <div className="flap-board__head">
                <h3>
                  <span aria-hidden="true">Departures · </span>
                  {group.sector}
                </h3>
                <span aria-hidden="true">City</span>
              </div>
              <ul className="flap-board__rows">
                {group.rows.map((row) => (
                  <li key={row.firm}>
                    <span className="sr-only">
                      {row.firm}, {row.city}
                    </span>
                    <span
                      aria-hidden="true"
                      className="flap-board__row"
                      data-row
                      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, fontSize: `${125 / columns}cqi` }}
                    >
                      {cells(row.firm, nameCells).map((glyph, index) => (
                        <span className="flap" data-flap={glyph} key={`n${index}`}>{glyph}</span>
                      ))}
                      <span />
                      {cells(row.city, CODE_CELLS).map((glyph, index) => (
                        <span className="flap flap--code" data-flap={glyph} key={`c${index}`}>{glyph}</span>
                      ))}
                    </span>
                  </li>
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

function cells(text: string, length: number): string[] {
  return Array.from(text.toLocaleUpperCase("en-GB").padEnd(length, " ").slice(0, length));
}
