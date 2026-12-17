"use client";

import { useState } from "react";
import type { PublicationAdminRow } from "@/lib/admin-data";
import { readReview, reviewUpdate } from "@/lib/publications/archive-review";
import styles from "./admin.module.css";

export function ArchiveReview() {
  const [reports, setReports] = useState<Awaited<ReturnType<typeof readReview>>>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);

  async function choose(file?: File) {
    if (!file) return;
    setBusy(true);
    setSkipped([]);
    setReports([]);
    try {
      const items = await readReview(file);
      setReports(items);
      setMessage(items.length + " reports ready to check.");
    } catch {
      setMessage("Choose the original Report review.json file.");
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    setBusy(true);
    setSkipped([]);
    let saved = 0;
    let done = 0;
    try {
      for (const [index, item] of reports.entries()) {
        setMessage("Checking " + (index + 1) + " of " + reports.length + " · " + saved + " saved");
        const url = "/api/admin/publications/" + item.id;
        const response = await fetch(url, { cache: "no-store" });
        if (response.status === 404) {
          setSkipped(prev => [...prev, "Report " + item.id.slice(-3) + " is missing"]);
          continue;
        }
        if (!response.ok) throw new Error();
        const { publication } = await response.json() as { publication: PublicationAdminRow };
        const change = await reviewUpdate(publication, item);
        if (change === "done") {
          done++;
          continue;
        }
        if (change !== "skipped") {
          const result = await fetch(url, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(change),
          });
          if (result.ok && (await result.json() as { ok?: boolean }).ok) {
            saved++;
            continue;
          }
          if (result.status !== 409) throw new Error();
        }
        setSkipped(prev => [...prev, publication.title]);
      }
      setMessage(saved + " saved · " + done + " already updated · " + (reports.length - saved - done) + " skipped");
      setReports([]);
    } catch {
      setMessage("Stopped after saving " + saved + ". Check your connection and sign-in, then try again. Saved drafts will be skipped.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p>Update headings, chart descriptions, subtitles and advisers in the private drafts.
      Reports edited since this review will be skipped. Nothing will be published.</p>
    <label>Choose Report review.json
      <input className={styles.input} type="file" accept=".json" disabled={busy}
        onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
    <p role="status">{message}</p>
    {reports.length > 0 && <button type="button" className={styles.button} disabled={busy} onClick={apply}>
      {busy ? "Updating drafts…" : "Apply review to private drafts"}
    </button>}
    {skipped.length > 0 && <details><summary>Skipped reports</summary>
      <ul>{skipped.map((name,i) => <li key={i}>{name}</li>)}</ul>
    </details>}
  </>;
}
