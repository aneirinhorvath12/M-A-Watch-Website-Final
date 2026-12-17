"use client";

import Image from "next/image";
import Link from "next/link";
import { isValidLinkedInUrl } from "@/lib/team-media";
import { FooterWordmark } from "@/components/site/brand-elements";
import {
  DEFAULT_SITE_CONTACT,
  type SiteContactContent,
} from "@/lib/site-content";

const reportLinks = [
  ["Strategic Deal Reports", "/reports/strategic"],
  ["Legal Reports", "/reports/legal"],
  ["Markets", "/markets"],
  ["Industry Watch", "/reports/industry"],
] as const;

const organisationLinks = [
  ["About M&A Watch", "/info"],
  ["Our team", "/team"],
  ["Apply", "/apply"],
  ["Training", "/training"],
  ["Admin sign in", "/admin/login"],
] as const;

function SocialLink({ label, href }: SiteContactContent["socialLinks"][number]) {
  if (!isValidLinkedInUrl(href)) {
    return <a href={href} rel="noreferrer">{label}</a>;
  }

  return (
    <a className="site-footer__linkedin" href={href} target="_blank" rel="noopener noreferrer">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <rect width="24" height="24" rx="2" />
        <g fill="var(--color-ink)">
          <circle cx="5.25" cy="5.25" r="2" />
          <path d="M3.5 8.6H7v11.9H3.5zM9.5 8.6h3.4v1.6c.7-1.2 2-1.9 3.6-1.9 3.3 0 4.2 2.1 4.2 5.4v6.8h-3.6v-6.2c0-1.6-.2-2.9-1.9-2.9s-2.1 1.3-2.1 2.9v6.2H9.5z" />
        </g>
      </svg>
      <span>{/^linkedin$/i.test(label) ? "Follow on LinkedIn" : label}</span>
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
  return (
    <footer className="site-footer">
      <div className="site-shell site-footer__top">
        <div className="site-footer__brand">
          <Link href="/" className="site-brand site-brand--footer" aria-label="M&A Watch home">
            <Image
              className="site-brand__mark"
              src="/brand/logo-white-mark-96.png"
              width={36}
              height={32}
              alt=""
              unoptimized
            />
            <span>M&amp;A Watch</span>
          </Link>
          <p>{contact.body}</p>
          <a className="site-footer__email" href={`mailto:${contact.email}`}>
            {contact.emailLabel}
          </a>
          {contact.socialLinks.length ? (
            <ul className="site-footer__social" aria-label="M&A Watch social channels">
              {contact.socialLinks.map((social) => (
                <li key={`${social.label}-${social.href}`}>
                  <SocialLink {...social} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="site-footer__links">
          <div>
            <h2>Explore</h2>
            <ul>
              {reportLinks.map(([label, href]) => (
                <li key={href}><Link href={href}>{label}</Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h2>Organisation</h2>
            <ul>
              {organisationLinks.map(([label, href]) => (
                <li key={href}><Link href={href}>{label}</Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h2>Policies</h2>
            <ul>
              <li><Link href="/privacy">Privacy</Link></li>
              <li><Link href="/retention">Data retention</Link></li>
              <li><Link href="/terms">Terms &amp; disclaimer</Link></li>
              <li><Link href="/accessibility">Accessibility</Link></li>
            </ul>
          </div>
        </div>
      </div>

      <FooterWordmark />
      <div className="site-shell site-footer__bottom">
        <p>© {new Date().getFullYear()} M&amp;A Watch. All rights reserved.</p>
        <p>Independent analysis. Not investment or legal advice.</p>
      </div>
    </footer>
  );
}
