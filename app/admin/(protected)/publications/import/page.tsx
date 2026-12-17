import Link from "next/link";
import { PageHeader, Panel, adminStyles as styles } from "@/components/admin/AdminUI";
import { ArchiveReview } from "@/components/admin/ArchiveReview";
import { ImportArchive } from "@/components/admin/ImportArchive";
import { requireSuperUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function ImportArchivePage() {
  await requireSuperUser("/admin/publications/import");
  return <>
    <Link className={styles.buttonQuiet} href="/admin/publications">All publications</Link>
    <PageHeader eyebrow="Publishing" title="Import Squarespace reports"
      description="Create private drafts from the December archive. You can review and publish each report later." />
    <Panel title="Review existing drafts">
      <div className={styles.panelBody}><ArchiveReview /></div>
    </Panel>
    <Panel title="M&A Watch Archive.zip">
      <div className={styles.panelBody}><ImportArchive /></div>
    </Panel>
  </>;
}
