"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Story } from "@/lib/publications/front-page";
import { ReportCover } from "@/components/publications/ReportCover";
import { ResearchLink } from "./research-dialog";
import styles from "./society.module.css";

export function useFeatureRotation(count: number) {
  const container = useRef<HTMLElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const node = container.current;
    if (!node || count < 2 || paused) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mouse = window.matchMedia("(hover: hover)");
    const timer = window.setInterval(() => {
      if (document.hidden || reduced.matches || document.querySelector("dialog[open]")) return;
      if (node.matches(":focus-within") && document.activeElement !== control.current) return;
      if (mouse.matches && node.matches(":hover") && !control.current?.matches(":hover")) return;
      const rect = node.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight) setIndex(i => (i + 1) % count);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  function select(i: number) {
    setPaused(true);
    setIndex((i + count) % count);
  }

  const toggle = count > 1 && (
    <button ref={control} type="button" className={styles.rotation}
      aria-label={paused ? "Play slideshow" : "Pause slideshow"} onClick={() => setPaused(!paused)}>
      {paused ? <Play size={15} /> : <Pause size={15} />}
    </button>
  );
  return { container, index: index < count ? index : 0, select, toggle, paused };
}

const slots = [styles.front, styles.left, styles.right];

export function FeaturedCovers({ features, label, readLabel }: {
  features: Story[]; label: string; readLabel: string;
}) {
  const { container, index, toggle } = useFeatureRotation(features.length);
  return (
    <section ref={container} className={styles.editions} aria-label={label}>
      {features.map((story, i) => (
        <ResearchLink key={story.href} className={`${styles.issue} ${slots[(i - index + features.length) % features.length]}`}
          label={readLabel + " — " + story.title} story={story}>
          <ReportCover cover={story.cover} type={story.type} placement="lead" priority={i === 0} />
        </ResearchLink>
      ))}
      {toggle}
    </section>
  );
}
