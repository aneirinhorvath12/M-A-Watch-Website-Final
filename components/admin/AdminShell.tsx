import Image from "next/image";
import Link from "next/link";
import { chatGPTSignOutPath } from "@/app/chatgpt-auth";
import type { AdminActor } from "@/lib/admin-auth";
import { AdminNav } from "./AdminNav";
import styles from "./admin.module.css";

function initials(name: string): string {
  const parts = name.split("@")[0].split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function AdminShell({ actor, children }: { actor: AdminActor; children: React.ReactNode }) {
  return (
    <div className={styles.adminRoot}>
      <a className={styles.skipLink} href="#admin-content">Skip to content</a>
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <Link href="/admin" className={styles.brand} aria-label="M&A Watch administration home">
            <Image className={styles.brandMark} src="/brand/logo-white-mark-96.png" width={36} height={32} alt="" unoptimized />
            <span className={styles.brandText}>
              <strong>M&amp;A Watch</strong>
              <span>Administration</span>
            </span>
          </Link>
          <AdminNav superUser={actor.role === "super_user"} />
          <div className={styles.account}>
            <span className={styles.accountAvatar} aria-hidden="true">{initials(actor.name)}</span>
            <div className={styles.accountText}>
              <div className={styles.accountName}>{actor.name}</div>
              <div className={styles.accountMeta}>
                {actor.role === "super_user" ? "Super User" : "Admin"} · {actor.email}
              </div>
            </div>
            <div className={styles.accountLinks}>
              <Link className={styles.signOut} href="/">View website</Link>
              <a className={styles.signOut} href={chatGPTSignOutPath("/")}>Sign out</a>
            </div>
          </div>
        </aside>
        <main id="admin-content" className={styles.main} tabIndex={-1}>
          <div className={styles.content}>{children}</div>
        </main>
      </div>
    </div>
  );
}
