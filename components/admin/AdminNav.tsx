"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./admin.module.css";

type IconName =
  | "overview"
  | "publications"
  | "applicants"
  | "applications"
  | "analytics"
  | "team"
  | "content"
  | "users"
  | "audit"
  | "guide";

type NavItem = { href: string; label: string; icon: IconName };

const ICON_PATHS: Record<IconName, React.ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="6" height="7" rx="1.2" />
      <rect x="11" y="3" width="6" height="4" rx="1.2" />
      <rect x="11" y="10" width="6" height="7" rx="1.2" />
      <rect x="3" y="13" width="6" height="4" rx="1.2" />
    </>
  ),
  publications: (
    <>
      <path d="M5 2.75h6.5L15.25 6.5v9.75a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3.75a1 1 0 0 1 1-1Z" />
      <path d="M11.25 2.75V6.5h4M7 10h6M7 13.25h4" />
    </>
  ),
  applicants: (
    <>
      <circle cx="7.5" cy="6.5" r="2.75" />
      <path d="M2.5 16.5c.4-2.8 2.4-4.5 5-4.5s4.6 1.7 5 4.5M13.25 4.25a2.75 2.75 0 0 1 0 4.9M15 12.4c1.4.6 2.3 2 2.5 4.1" />
    </>
  ),
  applications: (
    <>
      <path d="M3 5.5h8M15 5.5h2M3 10h2M9 10h8M3 14.5h8M15 14.5h2" />
      <circle cx="13" cy="5.5" r="1.9" />
      <circle cx="7" cy="10" r="1.9" />
      <circle cx="13" cy="14.5" r="1.9" />
    </>
  ),
  analytics: <path d="M3 17h14M5.5 14V9.5M10 14V4M14.5 14V7.5" />,
  team: (
    <>
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" />
      <circle cx="7.25" cy="8.75" r="1.75" />
      <path d="M4.75 13.5c.3-1.4 1.3-2.2 2.5-2.2s2.2.8 2.5 2.2M12 8h3M12 11.25h3" />
    </>
  ),
  content: (
    <>
      <rect x="2.75" y="3.25" width="14.5" height="13.5" rx="1.5" />
      <path d="M2.75 7.25h14.5M7.5 7.25v9.5" />
    </>
  ),
  users: (
    <>
      <path d="M10 2.5 4 4.75v4.5c0 3.7 2.4 6.7 6 8.25 3.6-1.55 6-4.55 6-8.25v-4.5L10 2.5Z" />
      <path d="m7.5 9.9 1.8 1.8 3.4-3.6" />
    </>
  ),
  audit: (
    <>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 5.75V10l2.75 1.75" />
    </>
  ),
  guide: (
    <>
      <path d="M10 5.25C8.4 4.1 6.1 3.6 3 3.75v11.5c3.1-.15 5.4.35 7 1.5 1.6-1.15 3.9-1.65 7-1.5V3.75c-3.1-.15-5.4.35-7 1.5Z" />
      <path d="M10 5.25v11.5" />
    </>
  ),
};

const OPERATIONS: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "overview" },
  { href: "/admin/publications", label: "Publications", icon: "publications" },
  { href: "/admin/applicants", label: "Applicants", icon: "applicants" },
  { href: "/admin/analytics", label: "Analytics", icon: "analytics" },
];

const WEBSITE: NavItem[] = [
  { href: "/admin/team", label: "Team", icon: "team" },
  { href: "/admin/content", label: "Page content", icon: "content" },
  { href: "/admin/application-settings", label: "Application settings", icon: "applications" },
];

const USERS: NavItem[] = [{ href: "/admin/users", label: "User accounts", icon: "users" }];

const GOVERNANCE: NavItem[] = [
  { href: "/admin/audit-log", label: "Audit history", icon: "audit" },
];

const HELP: NavItem[] = [{ href: "/admin/guide", label: "User guide", icon: "guide" }];

function active(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Links({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return items.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      className={`${styles.navLink} ${active(pathname, item.href) ? styles.navLinkActive : ""}`}
      aria-current={active(pathname, item.href) ? "page" : undefined}
    >
      <svg
        className={styles.navGlyph}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ICON_PATHS[item.icon]}
      </svg>
      {item.label}
    </Link>
  ));
}

export function AdminNav({ superUser }: { superUser: boolean }) {
  return (
    <nav className={styles.nav} aria-label="Administration">
      <p className={styles.navSection}>Operations</p>
      <Links items={OPERATIONS} />
      <p className={styles.navSection}>Website</p>
      <Links items={WEBSITE} />
      <p className={styles.navSection}>Governance</p>
      {superUser ? <Links items={USERS} /> : null}
      <Links items={GOVERNANCE} />
      <p className={styles.navSection}>Help</p>
      <Links items={HELP} />
    </nav>
  );
}
