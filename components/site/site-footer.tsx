"use client";

import { useEffect, useRef } from "react";
import { ChevronUp } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { isValidLinkedInUrl } from "@/lib/team-media";
import {
  DEFAULT_SITE_CONTACT,
  type SiteContactContent,
} from "@/lib/site-content";

function SocialLink({ label, href }: SiteContactContent["socialLinks"][number]) {
  if (!isValidLinkedInUrl(href)) {
    return <a href={href} rel="noreferrer">{label}</a>;
  }

  return (
    <a className="site-footer__linkedin" href={href} target="_blank" rel="noopener noreferrer">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <rect width="24" height="24" rx="2" />
        <g fill="white">
          <circle cx="5.25" cy="5.25" r="2" />
          <path d="M3.5 8.6H7v11.9H3.5zM9.5 8.6h3.4v1.6c.7-1.2 2-1.9 3.6-1.9 3.3 0 4.2 2.1 4.2 5.4v6.8h-3.6v-6.2c0-1.6-.2-2.9-1.9-2.9s-2.1 1.3-2.1 2.9v6.2H9.5z" />
        </g>
      </svg>
      <span className="sr-only">{/^linkedin$/i.test(label) ? "Follow on LinkedIn" : label}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function SiteFooter({
  content: contact = DEFAULT_SITE_CONTACT,
}: {
  /** Published (or, in previews, saved draft) contact content loaded on the server. */
  content?: SiteContactContent;
} = {}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, []);
  return (
    <footer className="site-footer">
      <div className="footer-line">
        <Link prefetch={false} href="/" className="footer-home" aria-label="M&A Watch home">
          <Image src="/brand/logo-white-mark-96.png" width={25} height={24} alt="" unoptimized />
          © {new Date().getFullYear()} M&amp;A Watch
        </Link>
        <div className="footer-contact">
          <a href={`mailto:${contact.email}`}>{contact.emailLabel}</a>
          {contact.socialLinks.map(social => <SocialLink key={social.href + social.label} {...social} />)}
        </div>
        <nav aria-label="Footer">
          <Link prefetch={false} href="/privacy">Privacy</Link>
          <Link prefetch={false} href="/terms">Terms</Link>
          <details ref={menu} onKeyDown={event => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}>
            <summary>More <ChevronUp size={15} aria-hidden /></summary>
            <div className="footer-menu" onClick={event => {
              if ((event.target as Element).closest("a") && menu.current) menu.current.open = false;
            }}>
              <p>{contact.body}</p>
              <Link prefetch={false} href="/retention">Data retention</Link>
              <Link prefetch={false} href="/accessibility">Accessibility</Link>
              <Link prefetch={false} href="/admin/login">Admin sign in</Link>
              <small>Independent analysis. Not investment or legal advice.</small>
            </div>
          </details>
        </nav>
      </div>
    </footer>
  );
}
