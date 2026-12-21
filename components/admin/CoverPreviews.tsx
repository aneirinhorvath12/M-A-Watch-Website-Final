"use client";

import { useState } from "react";
import { makeCoverCard } from "@/lib/cover-thumbnail";
import styles from "./admin.module.css";

type Cover = { id: string; assetId: string; src: string };

async function addCard({ id, assetId, src }: Cover) {
  const original = await fetch(src);
  if (!original.ok) return false;
  const card = await makeCoverCard(await original.blob());
  if (!card) return false;
  const form = new FormData();
  form.set("assetId", assetId);
  form.set("card", card, "preview");
  const response = await fetch(`/api/admin/publications/${encodeURIComponent(id)}/cover`, {
    method: "PATCH", body: form,
  });
  return response.ok;
}

export function CoverPreviews({ covers }: { covers: Cover[] }) {
  const [pending, setPending] = useState(covers);
  const [running, setRunning] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [message, setMessage] = useState("");

  async function prepare() {
    setRunning(true);
    setProcessed(0);
    setMessage("");
    const skipped: Cover[] = [];
    // Keep only one full-resolution image in memory at a time.
    for (const cover of pending) {
      if (!await addCard(cover).catch(() => false)) skipped.push(cover);
      setProcessed(count => count + 1);
    }
    setMessage(`Created ${pending.length - skipped.length} previews.` +
      (skipped.length ? ` Kept the originals for ${skipped.length} covers.` : ""));
    setPending(skipped);
    setRunning(false);
  }

  if (!covers.length) return null;
  return (
    <section className={styles.panel}>
      <div className={styles.panelBody}>
        <h2 className={styles.panelTitle}>Smaller report covers</h2>
        {pending.length > 0 && <>
          <p className={styles.hint}>Create lightweight copies for report lists. Original artwork stays intact.
            Keep this tab open while your browser downloads and resizes each cover.</p>
          <button type="button" className={styles.buttonSecondary} onClick={prepare} disabled={running}>
            {running ? `Processing ${processed} of ${pending.length}` : `Prepare previews (${pending.length})`}
          </button>
        </>}
        <p role="status" className={styles.hint}>{message}</p>
      </div>
    </section>
  );
}
