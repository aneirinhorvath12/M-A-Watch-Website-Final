import type { ReactNode } from "react";
import type { InlineText } from "@/lib/publications";
import styles from "./publications.module.css";

function isExternal(href: string): boolean {
  return href.startsWith("http://") || href.startsWith("https://");
}

export function InlineContent({ content }: { content: InlineText[] }) {
  return content.map((item, index) => {
    let node: ReactNode = item.text;
    if (item.marks?.includes("italic")) node = <em>{node}</em>;
    if (item.marks?.includes("bold")) node = <strong>{node}</strong>;
    if (item.href) {
      const note = /^#_edn(ref)?(\d+)$/.exec(item.href);
      const anchor = note && content[index-1]?.href !== item.href
        ? "_edn" + (note[1] ? "" : "ref") + note[2] : undefined;
      node = (
        <a
          id={anchor}
          className={styles.inlineLink}
          href={item.href}
          rel={isExternal(item.href) ? "noreferrer" : undefined}
          target={isExternal(item.href) ? "_blank" : undefined}
        >
          {node}
        </a>
      );
    }
    return <span key={`${index}-${item.text.slice(0, 24)}`}>{node}</span>;
  });
}
