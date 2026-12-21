import type { Metadata } from "next";
import { PageHeader, Panel, adminStyles as styles } from "@/components/admin/AdminUI";
import { requireAdmin } from "@/lib/admin-auth";
import { ADMIN_GUIDE, ADMIN_GUIDE_INTRODUCTION, ADMIN_GUIDE_TITLE } from "@/lib/admin-guide";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "User guide" };

export default async function AdminGuidePage() {
  await requireAdmin("/admin/guide");
  return (
    <>
      <PageHeader
        eyebrow="Help"
        title={ADMIN_GUIDE_TITLE}
        description={ADMIN_GUIDE_INTRODUCTION}
        actions={
          <>
            <a className={styles.buttonSecondary} href="/api/admin/guide" target="_blank" rel="noopener">Open as PDF</a>
            <a className={styles.button} href="/api/admin/guide?download=1">Download PDF</a>
          </>
        }
      />
      <div className={styles.notice}>
        The PDF is generated when you open it, so it always matches this page and carries today&rsquo;s date.
      </div>
      <Panel title="Contents" meta={`${ADMIN_GUIDE.length} sections`}>
        <ol className={styles.guideContents}>
          {ADMIN_GUIDE.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.title}</a>
              <span>{section.summary}</span>
            </li>
          ))}
        </ol>
      </Panel>
      {ADMIN_GUIDE.map((section, index) => (
        <section className={`${styles.panel} ${styles.guideSection}`} id={section.id} key={section.id} aria-labelledby={`${section.id}-title`}>
          <div className={styles.panelBody}>
            <p className={styles.eyebrow}>{String(index + 1).padStart(2, "0")} · {section.location}</p>
            <h2 className={styles.guideTitle} id={`${section.id}-title`}>{section.title}</h2>
            <p className={styles.guideSummary}>{section.summary}</p>
            <div className={styles.guideBody}>
              {section.blocks.map((block, position) => {
                const key = `${section.id}-${position}`;
                if (block.type === "heading") return <h3 key={key}>{block.text}</h3>;
                if (block.type === "paragraph") return <p key={key}>{block.text}</p>;
                if (block.type === "steps") return <ol key={key}>{block.items.map((text) => <li key={text}>{text}</li>)}</ol>;
                if (block.type === "list") return <ul key={key}>{block.items.map((text) => <li key={text}>{text}</li>)}</ul>;
                return <p className={styles.guideNote} key={key}><strong>Good to know</strong>{block.text}</p>;
              })}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
