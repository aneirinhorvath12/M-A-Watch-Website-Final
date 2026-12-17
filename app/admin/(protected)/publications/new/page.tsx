import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { UploadReport } from "@/components/admin/UploadReport";
import styles from "@/components/admin/report-studio.module.css";
export const dynamic = "force-dynamic";
export default async function NewPublicationPage(){
  await requireAdmin("/admin/publications/new");
  return <div className={styles.workspace}>
    <Link href="/admin/publications" className={styles.back}>All publications</Link>
    <div className={styles.heading}><h1>New publication</h1></div>
    <UploadReport today={new Date().toISOString().slice(0,10)}/>
  </div>;
}
