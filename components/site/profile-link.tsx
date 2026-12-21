"use client";

import { Fragment, lazy, Suspense, useState } from "react";
import styles from "./team-profile.module.css";

const ProfileSheet = lazy(() => import("./team-profile-dialog").then(module => ({ default: module.ProfileSheet })));

export function ProfileLink({ name, slug }: { name: string; slug?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!slug) return name;
  return <>
    <a href={"/team#profile-" + slug} className={styles.credit} aria-haspopup="dialog"
      onClick={event => {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setOpen(true);
      }}>{name}</a>
    {open && <Suspense fallback={null}>
      <ProfileSheet slug={slug} close={() => setOpen(false)} />
    </Suspense>}
  </>;
}

export function Byline({ names, profiles }: { names: string[]; profiles?: (string | null)[] }) {
  if (!profiles?.some(Boolean)) return names.join(", ");
  return names.map((name, index) => <Fragment key={index}>
    {index > 0 && ", "}<ProfileLink name={name} slug={profiles[index]} />
  </Fragment>);
}
