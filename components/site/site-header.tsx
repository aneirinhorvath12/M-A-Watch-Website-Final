"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ResearchSearch } from "./research-dialog";
import styles from "./research.module.css";

const links = [
  ["/", "Home"], ["/reports", "Research"], ["/training", "Training"], ["/team", "Team"], ["/info", "About"],
];

export function SiteHeader({ applicationsOpen, trainingVisible }: {
  applicationsOpen: boolean | null;
  trainingVisible: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const join = applicationsOpen === false ? "How to apply" : "Join us";
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape" && menu) {
        setMenu(false);
        toggle.current?.focus();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setMenu(false);
        setSearch(true);
      }
    }
    function outside(event: Event) {
      if (!header.current?.contains(event.target as Node)) setMenu(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keydown);
    };
  }, [menu]);
  return <>
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <header className={styles.header} ref={header}>
      <div className={styles.nav}>
        <Link prefetch={false} className={styles.logo} href="/" aria-label="M&A Watch home" onClick={() => setMenu(false)}>
          <Image src="/brand/logo-black-mark-96.png" width={34} height={32} alt="" priority unoptimized />
          M&amp;A Watch
        </Link>
        <nav id="primary-navigation" aria-label="Primary navigation" data-open={menu}>
          {links.map(([href, label]) => {
            if (href === "/training" && !trainingVisible) return null;
            const current = (href !== "/" && pathname.startsWith(href)) || (href === "/reports" && pathname.startsWith("/markets"));
            return <Link prefetch={false} key={href} href={href} aria-current={pathname === href ? "page" : current ? "true" : undefined}
              onClick={() => setMenu(false)}>{label}</Link>;
          })}
          <Link prefetch={false} href="/apply" className={styles.mobile} onClick={() => setMenu(false)}>{join}</Link>
        </nav>
        <div className={styles.tools}>
          <button aria-label="Search research" aria-haspopup="dialog" onClick={() => { setMenu(false); setSearch(true); }}>
            <Search size={22} strokeWidth={1.7} />
          </button>
          <Link prefetch={false} className={styles.join} href="/apply">{join}</Link>
          <button className={styles.mobile} ref={toggle} aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu} aria-controls="primary-navigation" onClick={() => setMenu(!menu)}>
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
    {search && <ResearchSearch close={() => setSearch(false)} />}
  </>;
}
