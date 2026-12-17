"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { readArchive } from "@/lib/publications/archive-reader";
import styles from "./admin.module.css";

type Reports = Awaited<ReturnType<typeof readArchive>>;
type Result = { id: string; created: boolean };

export function ImportArchive() {
  const [reports, setReports] = useState<Reports>([]);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const paused = useRef(false);
  const imported = Object.values(results);
  const pending = reports.filter(r => !results[r.id]);
  const sample = reports.filter((r,i) => reports.findIndex(x => x.collection === r.collection) === i);

  async function choose(file?: File) {
    if (!file) return;
    setError("");
    setBusy(true);
    setMessage("Checking the archive…");
    try {
      const { readArchive } = await import("@/lib/publications/archive-reader");
      const archive = await readArchive(file);
      setReports(archive);
      setMessage("102 reports ready · 28 Strategic · 64 Legal · 10 Markets");
    } catch {
      setError("Choose the original M&A Watch Archive.zip saved on 17 December.");
      setMessage("");
    } finally { setBusy(false); }
  }

  async function start(batch: Reports) {
    paused.current = false;
    setBusy(true);
    setError("");
    try {
      for (const item of batch) {
        if (paused.current) break;
        setMessage("Saving “" + item.title + "”…");
        const response = await fetch("/api/admin/publications/import", {
          method: "POST", body: item.form(), credentials: "same-origin",
        });
        const data = await response.json() as Result & { ok?: boolean; error?: string };
        if (!response.ok || !data.ok || typeof data.id !== "string") {
          setError(item.title + " — " + (data.error || "Sign in again and resume the import."));
          return;
        }
        setResults(previous => ({ ...previous, [item.id]: {id: data.id, created: data.created} }));
      }
    } catch {
      setError("The connection stopped. Try again to continue from the last saved draft.");
    } finally {
      setMessage("");
      setBusy(false);
    }
  }

  return <>
    {!reports.length && <p><label>Choose the original ZIP file on this computer.
      <input type="file" className={styles.input} accept=".zip" disabled={busy}
        onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
    </label></p>}
    <p role="status">{message}</p>
    {error && <p role="alert" className={styles.noticeError}>{error}</p>}
    {reports.length > 0 && <>
      <progress aria-label="Reports processed" value={imported.length} max={reports.length} style={{width:"100%"}} />
      <p>{imported.length} of {reports.length} checked · {imported.filter(r=>r.created).length} drafts created · {imported.filter(r=>!r.created).length} already saved</p>
      {pending.length ? <>
        <p>Keep this page open while importing. If you close it, select the same ZIP to resume. Existing reports and edits are kept.</p>
        <div className={styles.buttonRow}>
          {busy ? <button className={styles.buttonSecondary} onClick={()=>{ paused.current = true; }}>Pause after this report</button> : <>
            <button className={styles.button} onClick={()=>start(pending)}>
              {error ? "Retry import" : imported.length ? "Import remaining drafts" : "Import all 102 drafts"}
            </button>
            {!imported.length && <button className={styles.buttonSecondary} onClick={()=>start(sample)}>Try one from each collection (7)</button>}
          </>}
        </div>
      </> : <Link className={styles.button} href="/admin/publications?status=draft">Review drafts</Link>}
      {!!imported.length && <details open={!busy && imported.length<=7}>
        <summary>View saved reports</summary>
        <ul>{reports.map(item => results[item.id] && <li key={item.id}>
          <Link href={"/admin/publications/"+results[item.id].id} target="_blank" rel="noreferrer">{item.title}</Link>
        </li>)}</ul>
      </details>}
    </>}
  </>;
}
