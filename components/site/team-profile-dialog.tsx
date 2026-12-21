"use client";

import Image from "next/image";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import type { TeamDirectoryMember } from "@/lib/team-directory";
import { CREDIT_ROLES, type Credit } from "@/lib/publications/credits";
import type { Story } from "@/lib/publications/front-page";
import { Art, ResearchLink, Sheet } from "./research-dialog";
import styles from "./team-profile.module.css";

type Profile = {
  member: TeamDirectoryMember;
  details: { label: string; value: string }[];
  work: (Story & { roles: Credit["role"][] })[];
};

function ProfileContent({ member, details, work }: Profile) {
  const words = member.name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ""].map(word => word?.[0]).join("").toUpperCase();
  return (
    <article className={styles.profile}>
      <header>
        {member.photoKey && member.photoAlt ? (
          <Image src={member.photoKey} alt={member.photoAlt} width={96} height={96} />
        ) : <span aria-hidden="true">{initials}</span>}
        <div>
          <p>{member.stage === "alumni" ? "Alumni · " : ""}{member.role}</p>
          <h2>{member.name}</h2>
          {member.linkedInUrl && <a href={member.linkedInUrl} target="_blank" rel="noreferrer">
            LinkedIn <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span>
          </a>}
        </div>
      </header>
      {member.bio && <p className={styles.bio}>{member.bio}</p>}
      <dl>{details.map(detail => (
        <div key={detail.label}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>
      ))}</dl>
      <h3>Published work</h3>
      {work.length ? work.map(story => (
        <ResearchLink fromProfile className={styles.story} story={story} key={story.href}>
          {story.cover && <span><Art story={story} /></span>}
          <div>{story.title}<small>{story.roles.map(role => CREDIT_ROLES[role]).join(", ")} · {story.tag} · {new Date(story.date).toLocaleDateString("en-GB", {
            timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
          })}</small></div>
          <span aria-hidden="true">→</span>
        </ResearchLink>
      )) : <p>No published reports yet. <a href="/reports">Browse all research</a></p>}
    </article>
  );
}

export function ProfileSheet({ slug, close }: { slug: string; close: () => void }) {
  const [profile, setProfile] = useState<Profile | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/team/profile?slug=" + encodeURIComponent(slug), { signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<Profile> : null)
      .then(result => { if (!controller.signal.aborted) setProfile(result); })
      .catch(() => { if (!controller.signal.aborted) setProfile(null); });
    return () => controller.abort();
  }, [slug]);

  return (
    <Sheet label={profile?.member.name ?? "Team profile"} close={close}>
      {profile ? <ProfileContent {...profile} /> : (
        <p className={styles.message} role="status">
          {profile === null ? "This profile is unavailable." : "Loading profile…"}
        </p>
      )}
    </Sheet>
  );
}

export function TeamProfileDialog({ children }: { children: ReactNode }) {
  const [slug, setSlug] = useState("");
  useEffect(() => {
    const sync = () => setSlug(/^#profile-([a-z0-9-]+)$/.exec(location.hash)?.[1] ?? "");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  function open(event: MouseEvent<HTMLDivElement>) {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#profile-"]');
    if (!link) return;
    event.preventDefault();
    // Keep the roster in place and avoid asking the router to load Team again.
    history.pushState({ ...history.state, teamProfile: true }, "", link.hash);
    setSlug(link.hash.slice("#profile-".length));
  }

  function close() {
    if (history.state?.teamProfile) {
      history.back();
    } else {
      // Opening a shared profile link directly has no previous Team history entry.
      history.replaceState(history.state, "", location.pathname + location.search);
      setSlug("");
    }
  }

  return (
    <>
      <div className="site-shell team-groups" onClick={open}>{children}</div>
      {slug && <ProfileSheet key={slug} slug={slug} close={close} />}
    </>
  );
}
