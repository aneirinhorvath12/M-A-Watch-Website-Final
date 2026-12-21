import { coverThumbnail } from "@/lib/cover-thumbnail";
import type { PublicationCover, PublicationType } from "@/lib/publications/types";
import styles from "./report-cover.module.css";

type Props = {
  cover?: PublicationCover;
  type: PublicationType;
  placement?: "card" | "lead" | "detail" | "admin";
  priority?: boolean;
  edition?: string;
  slug?: string;
};

// The three series use different line patterns, without pretending to chart deal data.
function SeriesArtwork({ type, edition, slug = "" }: Pick<Props, "type" | "edition" | "slug">) {
  // Keep the illustration consistent across lists while varying adjacent covers.
  const seed = Array.from(slug).reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) % 997, 0);
  const offset = seed % 140 - 70;
  return (
    <span className={styles.series} aria-hidden="true">
      <span className={styles.brand}>M&amp;A WATCH</span>
      <span className={styles.seriesName}>{type}</span>
      <svg viewBox="0 0 360 300" preserveAspectRatio="none" fill="none" stroke="currentColor">
        {Array.from({ length: 32 }, (_, i) => {
          const y = i * 5;
          const paths = {
            strategic: `M-10 ${170+y} C${120+offset} ${350-y} ${234+offset} ${80+y*1.4} 370 ${124+y}`,
            legal: `M-10 ${135+y} L${170+offset} ${257+y/2} L370 ${105+y}`,
            markets: `M-10 ${250+y/2} Q${100+offset} ${70+y*2} ${192+offset} ${222+y/2} T390 ${99+y}`,
          };
          return <path key={i} d={paths[type]} />;
        })}
      </svg>
      {edition && <span className={styles.edition}>{edition}</span>}
    </span>
  );
}

export function ReportCover({ cover, type, placement = "card", priority, edition, slug }: Props) {
  // Use the access-controlled original. The optimiser rejects nonstandard
  // fallback widths such as 1086 even when the responsive sizes work.
  const illustrated = cover && Math.abs(cover.width / cover.height - 0.75) < 0.005;
  return (
    <span className={styles.stage} data-placement={placement} data-series={type}
      data-format={illustrated ? "portrait" : cover ? "original" : "series"}>
      {cover ? (
        <span className={styles.paper}>
          <img src={placement === "lead" || placement === "card" ? coverThumbnail(cover.src) : cover.src} alt={cover.alt} width={cover.width} height={cover.height}
            loading={placement === "detail" || placement === "lead" ? "eager" : "lazy"}
            decoding="async" fetchPriority={priority || placement === "detail" ? "high" : "auto"} />
          {illustrated && (
            <span aria-hidden="true" className={styles.masthead}>
              <span>M&amp;A WATCH</span>
              <span>{type === "strategic" ? "Finance" : type}</span>
            </span>
          )}
        </span>
      ) : <SeriesArtwork type={type} edition={edition} slug={slug} />}
    </span>
  );
}
