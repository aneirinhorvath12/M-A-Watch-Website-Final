"use client";

import { createContext, useContext, useRef, useState, useCallback, type MouseEvent, type ReactNode } from "react";
import studio from "./report-studio.module.css";
import styles from "./admin.module.css";

type EditSession = {
  currentVersion(): number;
  recordVersion(next: number): void;
  busy: boolean;
  begin(): boolean;
  finish(version?: number): void;
};

const Context = createContext<EditSession | null>(null);
export const usePublicationEditSession = () => useContext(Context);

// Forms and autosave use the last version this tab actually saved. A router
// refresh alone must never give older, uncontrolled inputs a newer token.
export function PublicationEditSession({ initial, children }: { initial: number; children: ReactNode }) {
  const version = useRef(initial);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(initial);
  const currentVersion = useCallback(() => version.current, []);
  const recordVersion = useCallback((next: number) => {
    version.current = next;
    setSaved(next);
  }, []);
  function begin() {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    return true;
  }
  function finish(next?: number) {
    if (typeof next === "number") recordVersion(next);
    locked.current = false;
    setBusy(false);
  }
  return <Context.Provider value={{ currentVersion, recordVersion, busy, begin, finish }}>
    {initial > saved && <p className={styles.noticeWarning} role="alert">
      This report has changed. Copy any unsaved edits before reloading.
    </p>}
    {children}
  </Context.Provider>;
}

// Keep the editor and its undo stack mounted across view changes. Navigating
// via the router here can replay a cached article after an autosave.
export function ReportViews({ base, initialDetails, details, children }: {
  base: string; initialDetails: boolean; details: ReactNode; children: ReactNode;
}) {
  const [showDetails, setDetails] = useState(initialDetails);
  const session = usePublicationEditSession();
  function select(event: MouseEvent<HTMLAnchorElement>, next: boolean) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (session?.busy) return;
    window.history.replaceState(window.history.state, "", event.currentTarget.href);
    setDetails(next);
  }
  return <>
    <nav className={studio.tabs} aria-label="Report views">
      <a data-report-view href={base} aria-current={!showDetails ? "page" : undefined}
        onClick={event => select(event, false)}>Publishing</a>
      <a data-report-view href={base + "?view=details"} aria-current={showDetails ? "page" : undefined}
        onClick={event => select(event, true)}>Report details</a>
    </nav>
    <div hidden={!showDetails}>{details}</div>
    <div hidden={showDetails}>{children}</div>
  </>;
}
