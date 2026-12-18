"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import type { MappedUniversity } from "@/lib/universities";
import { clusterUniversities, type UniversityCluster } from "./university-clusters";
import { WORLD_DOTS } from "./world-dots";
import styles from "./university-map.module.css";

/** The width the map is drawn at before the browser reports its real size. */
const DEFAULT_MAP_WIDTH_PX = 1000;
/**
 * How close, in screen pixels, a pointer must be to a dot to select it. Dots
 * can sit closer together than a comfortable touch target, so the map picks
 * the nearest dot instead of giving each one a hit area that overlaps others.
 */
const POINTER_REACH_PX = 22;
/** Longer lists end with a link to the Team page. */
const MAX_MEMBERS_SHOWN = 8;

function people(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

function clusterLabel(cluster: UniversityCluster): string {
  const names = cluster.universities.map((university) => university.name);
  const list = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(names);
  return `${list}: ${people(cluster.memberCount)}`;
}

export function UniversityMap({ universities }: { universities: readonly MappedUniversity[] }) {
  const root = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cardId = useId();
  const [mapWidth, setMapWidth] = useState(DEFAULT_MAP_WIDTH_PX);
  // The open university, and whether a click or tap is holding it open.
  const [open, setOpen] = useState<{ id: string; pinned: boolean } | null>(null);

  const clusters = useMemo(() => clusterUniversities(universities, mapWidth), [universities, mapWidth]);
  const active = open
    ? clusters.find((cluster) => cluster.universities.some((university) => university.id === open.id))
    : undefined;

  useEffect(() => {
    const element = figure.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setMapWidth(width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    const onPointer = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  useEffect(() => () => clearTimeout(closing.current), []);

  const keepOpen = () => clearTimeout(closing.current);
  const preview = (id: string) => {
    keepOpen();
    setOpen((current) => (current?.pinned ? current : { id, pinned: false }));
  };
  // The short delay stops the card flickering as the pointer crosses between dots.
  const endPreview = () => {
    keepOpen();
    closing.current = setTimeout(
      () => setOpen((current) => (current?.pinned ? current : null)),
      140,
    );
  };
  // Previews follow a mouse or the keyboard only. A touch must not change the
  // page before its click, or mobile browsers drop the click.
  const previewOn = (id: string) => ({
    onFocus: (event: FocusEvent<HTMLButtonElement>) => {
      if (event.currentTarget.matches(":focus-visible")) preview(id);
    },
    onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse") preview(id);
    },
    onPointerLeave: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse") endPreview();
    },
  });
  const toggle = (ids: readonly string[]) => {
    keepOpen();
    setOpen((current) =>
      current?.pinned && ids.includes(current.id) ? null : { id: ids[0], pinned: true },
    );
  };

  const nearest = (event: { clientX: number; clientY: number }) => {
    const box = figure.current?.getBoundingClientRect();
    if (!box || box.width === 0) return undefined;
    const scale = box.width / WORLD_DOTS.width;
    let found: UniversityCluster | undefined;
    let reach = POINTER_REACH_PX;
    for (const cluster of clusters) {
      const distance = Math.hypot(
        cluster.x * scale - (event.clientX - box.left),
        cluster.y * scale - (event.clientY - box.top),
      );
      if (distance < reach) {
        reach = distance;
        found = cluster;
      }
    }
    return found;
  };
  const hovered = useRef<string | undefined>(undefined);
  const onMapPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    const cluster = nearest(event);
    event.currentTarget.style.cursor = cluster ? "pointer" : "";
    if (cluster?.key === hovered.current) return;
    hovered.current = cluster?.key;
    if (cluster) preview(cluster.universities[0].id);
    else endPreview();
  };
  const onMapPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    hovered.current = undefined;
    endPreview();
  };
  const onMapClick = (event: MouseEvent<HTMLDivElement>) => {
    // Keyboard activation arrives on the dot's own button.
    if ((event.target as Element).closest("button")) return;
    const cluster = nearest(event);
    if (cluster) toggle(cluster.universities.map((university) => university.id));
    else setOpen(null);
  };

  const shown = active
    ? active.universities.flatMap((university) =>
        university.members.map((member) => ({ university, member })),
      )
    : [];
  const visible = new Set(shown.slice(0, MAX_MEMBERS_SHOWN).map(({ member }) => member));
  const hiddenCount = shown.length - visible.size;

  return (
    <div className={styles.map} ref={root}>
      <div className={styles.figure}>
        <div
          className={styles.canvas}
          onClick={onMapClick}
          onPointerLeave={onMapPointerLeave}
          onPointerMove={onMapPointerMove}
          ref={figure}
        >
          <svg
            aria-hidden="true"
            className={styles.land}
            focusable="false"
            viewBox={`0 0 ${WORLD_DOTS.width} ${WORLD_DOTS.height}`}
          >
            <path d={WORLD_DOTS.path} strokeWidth={WORLD_DOTS.step * 0.4} />
          </svg>
          <ul className={styles.dots} aria-label="Universities on the map">
            {clusters.map((cluster) => {
              const ids = cluster.universities.map((university) => university.id);
              const isActive = cluster === active;
              return (
                <li
                  key={cluster.key}
                  style={{
                    left: `${((cluster.x / WORLD_DOTS.width) * 100).toFixed(3)}%`,
                    top: `${((cluster.y / WORLD_DOTS.height) * 100).toFixed(3)}%`,
                  }}
                >
                  <button
                    aria-controls={isActive ? cardId : undefined}
                    aria-expanded={isActive}
                    aria-label={clusterLabel(cluster)}
                    className={styles.dot}
                    data-active={isActive || undefined}
                    data-dimmed={(active && !isActive) || undefined}
                    onBlur={endPreview}
                    onClick={() => toggle(ids)}
                    onFocus={(event) => {
                      if (event.currentTarget.matches(":focus-visible")) preview(ids[0]);
                    }}
                    type="button"
                  >
                    <span>{cluster.universities.length > 1 ? cluster.universities.length : null}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {active ? (
          <div
            className={styles.card}
            data-side={active.x < WORLD_DOTS.width * 0.3 ? "start" : active.x > WORLD_DOTS.width * 0.7 ? "end" : "middle"}
            data-pinned={open?.pinned || undefined}
            data-drop={active.y < WORLD_DOTS.height * 0.5 ? "below" : "above"}
            id={cardId}
            onBlur={endPreview}
            onFocus={keepOpen}
            role="group"
            aria-label={clusterLabel(active)}
            style={{
              "--x": `${((active.x / WORLD_DOTS.width) * 100).toFixed(3)}%`,
              "--y": `${((active.y / WORLD_DOTS.height) * 100).toFixed(3)}%`,
            } as CSSProperties}
          >
            {active.universities.map((university) => {
              const members = university.members.filter((member) => visible.has(member));
              if (members.length === 0) return null;
              return (
                <section key={university.id}>
                  <h3>{university.name}</h3>
                  {university.place ? <p className={styles.place}>{university.place}</p> : null}
                  <ul>
                    {members.map((member, index) => (
                      <li key={`${member.name}-${member.role}-${index}`}>
                        <strong>{member.name}</strong>
                        <span>{member.role}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {hiddenCount > 0 ? (
              <Link className={styles.more} href="/team">
                And {hiddenCount} more on the Team page <ArrowRight size={15} aria-hidden />
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      <ul className={styles.chips} aria-label="Universities">
        {universities.map((university) => {
          const isActive = Boolean(active?.universities.includes(university));
          return (
            <li key={university.id}>
              <button
                aria-pressed={Boolean(open?.pinned) && isActive}
                data-active={isActive || undefined}
                onBlur={endPreview}
                onClick={() => toggle([university.id])}
                {...previewOn(university.id)}
                type="button"
              >
                {university.name}
                <span aria-hidden="true">{university.members.length}</span>
                <span className={styles.hidden}>, {people(university.members.length)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
