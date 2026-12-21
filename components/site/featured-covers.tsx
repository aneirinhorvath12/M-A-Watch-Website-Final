"use client";

import { useState } from "react";
import type { Story } from "@/lib/publications/front-page";
import { ReportCover } from "@/components/publications/ReportCover";
import { ResearchLink } from "./research-dialog";
import styles from "./society.module.css";

const slots = [styles.centre, styles.left, styles.right];

export function FeaturedCovers({ features, label, readLabel }: {
  features: Story[]; label: string; readLabel: string;
}) {
  const [selected, select] = useState(0);
  const front = selected < features.length ? selected : 0;
  return (
    <section className={styles.editions} aria-label={label}>
      {features.map((story, i) => (
        // Keep each hit area still so changing the stacking order under the
        // pointer cannot switch back or open the wrong report.
        <div key={story.href} className={`${styles.issue} ${slots[i]}`} data-front={i === front}
          onPointerEnter={event => { if (event.pointerType === "mouse") select(i); }}
          onFocus={event => { if (event.target.matches(":focus-visible")) select(i); }}
          onClickCapture={event => {
            // Touch users can bring a cover forward before opening its preview.
            if (i === front || event.detail === 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            select(i);
          }}>
          <ResearchLink label={readLabel + " — " + story.title} story={story}>
            <ReportCover cover={story.cover} type={story.type} placement="lead" priority={i === 0} />
          </ResearchLink>
        </div>
      ))}
    </section>
  );
}
