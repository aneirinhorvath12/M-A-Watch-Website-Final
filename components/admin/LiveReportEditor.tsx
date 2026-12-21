"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Monitor, Smartphone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { INDUSTRIES } from "@/lib/publications/industries";
import { reportContents, type ContentsItem } from "@/lib/publications/contents";
import type { ArticleBlock } from "@/lib/publications/types";
import { ReportCredits } from "./ReportCredits";
import type { Credit } from "@/lib/publications/credits";
import { ReportWriter } from "./ReportWriter";
import { ReportDialog } from "./ReportDialog";
import { useReportDraft } from "./useReportDraft";
import ui from "./report-studio.module.css";
import styles from "./live-report.module.css";

type Fields = {
  title: string; summary: string; credits: Credit[]; chapter: string; date: string;
  industry: string; financialAdvisors: string; legalAdvisors: string; otherAdvisors: string; featured: boolean;
};
type Cover = { src: string; alt: string };
type Props = {
  id: string; base: number; version: string | null; initial: ArticleBlock[];
  fields: Fields; cover?: Cover; liveCover?: string; liveTitle: string;
  details: boolean; pdfOnly: boolean; source: string | null;
  revisions: { id: string; number: number; date: string; full: boolean; compatible: boolean }[];
};
type Edition = "live" | "draft";
type Jump = (id: string, edit?: boolean) => void;

export function LiveReportEditor(props: Props) {
  const { id, base, initial, pdfOnly } = props;
  const { edit, flush, run, state, version, busy, error, setError, request } = useReportDraft(id, base, props.version);
  const [fields, setFields] = useState(props.fields);
  const [details, setDetails] = useState(props.details);
  const [cover, setCover] = useState(props.cover);
  const [coverForm, showCover] = useState(false);
  const [outline, showOutline] = useState(false);
  const [contents, setContents] = useState(() => reportContents(initial));
  const [edition, setEdition] = useState<Edition | null>(null);
  const [published, setPublished] = useState<{ base: number; revision?: string } | null>(null);
  const [phone, setPhone] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [changes, setChanges] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const jump = useRef<Jump>(() => {});
  const connect = useCallback((fn: Jump) => { jump.current = fn; }, []);
  const change = useCallback((body: ArticleBlock[]) => {
    setContents(reportContents(body));
    edit({ body });
  }, [edit]);
  const onSave = useCallback(() => { void flush(); }, [flush]);
  const hasDraft = Boolean(version) || state !== "saved";
  const previewBase = published?.base ?? base;
  const previewKey = edition === "draft" ? version : String(previewBase);
  const src = "/preview/publications/" + id + "?edition=" + edition + "&base=" + previewBase +
    "&version=" + encodeURIComponent(version ?? "");

  useEffect(() => {
    if (edition && !dialog.current?.open) dialog.current?.showModal();
  }, [edition]);

  function openPreview(view: Edition) {
    if (view === edition) return;
    void run(async () => {
      setLoaded("");
      setEdition(view);
    });
  }

  function closePreview() {
    if (busy) return;
    if (published) { window.location.reload(); return; }
    dialog.current?.close();
    setEdition(null);
    setError("");
  }

  function publish() {
    void run(async () => {
      const result = await request("publish");
      setPublished({ base: result.base!, revision: result.revision! });
      setLoaded("");
      setEdition("live");
    });
  }

  function undo() {
    void run(async () => {
      const result = await request("undo", { revision: published!.revision, base: published!.base, version: null });
      setPublished({ base: result.base! });
      setLoaded("");
    });
  }

  function action(name: "discard" | "restore" | "withdraw", message: string, revision?: string) {
    if (!window.confirm(message)) return;
    void run(async () => {
      await request(name, { revision });
      window.location.reload();
    });
  }

  function field<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields(old => ({ ...old, [key]: value }));
    edit({ [key]: value });
  }

  function outlineList(items: ContentsItem[]) {
    return <ol>{items.map(item => <li key={item.id}>
      <button onClick={() => {
        showOutline(false);
        requestAnimationFrame(() => jump.current(item.id));
      }}>{item.text}</button>
      {item.children.length > 0 && outlineList(item.children)}
    </li>)}</ol>;
  }

  function upload(data: FormData) {
    void run(async () => {
      const file = data.get("cover");
      if (!(file instanceof File)) return;
      const { makeCoverCard } = await import("@/lib/cover-thumbnail");
      const card = await makeCoverCard(file).catch(() => null);
      if (card) data.set("card", card, "preview");
      const result = await request("cover", {}, data);
      setCover(result.cover);
      showCover(false);
    });
  }

  const title = <label>Title<input maxLength={220} value={fields.title}
    onChange={e => field("title", e.target.value)} /></label>;
  const summary = <label>Summary<textarea rows={3} maxLength={1200} value={fields.summary}
    onChange={e => field("summary", e.target.value)} /></label>;

  return <div className={ui.workspace}>
    <Link className={ui.back} href="/admin/publications">All publications</Link>
    <div className={ui.studio}>
      <div className={ui.actions}>
        <div role="group" className={styles.switcher}>
          {!pdfOnly && <button aria-pressed={!details} onClick={() => setDetails(false)}>Article</button>}
          <button aria-pressed={details} onClick={() => setDetails(true)}>Report details</button>
        </div>
        <div className={ui.row}>
          <span className={styles.saved} role="status">
            {state === "saved" && <Check size={15} />}
            {state === "saving" ? "Saving…" : state === "error" ? "Not saved" : version ? "Draft saved privately" : "No unpublished changes"}
          </span>
          {state === "error" && <button onClick={onSave}>Retry save</button>}
          <button className={ui.primary} disabled={busy} onClick={() => openPreview(hasDraft ? "draft" : "live")}>
            {hasDraft ? "Preview changes" : "Preview"} <ArrowRight size={16} />
          </button>
        </div>
      </div>
      {error && !edition && !coverForm && <p role="alert" className={ui.alert}>{error}</p>}
      <div className={styles.frame} inert={busy}>
        <aside className={styles.side}>
          {props.liveCover && <Image unoptimized width={84} height={112} src={props.liveCover} alt="" />}
          <strong className={styles.live}>Live</strong>
          <h1>{props.liveTitle}</h1>
          <p>Readers see this version until you publish.</p>
          <button onClick={() => openPreview("live")}>View live report</button>
          {props.source && <a href={props.source} target="_blank" rel="noreferrer">Open source PDF ↗</a>}
          {!details && contents.length > 0 && <nav aria-label="Contents"><h3>Contents</h3>{outlineList(contents)}</nav>}
          {hasDraft && <button className={styles.remove} onClick={() => action("discard",
            "Discard the private changes? The live report will stay as it is.")}>Discard changes</button>}
        </aside>
        <div className={styles.editor}>
          {!pdfOnly && <section className={ui.paper} hidden={details}>
            <div className={styles.intro}>
              <textarea rows={2} className={styles.headline} aria-label="Title" placeholder="Report title"
                maxLength={220} value={fields.title} onChange={e => field("title", e.target.value)} />
              <textarea rows={2} aria-label="Summary" placeholder="Add a summary" maxLength={1200}
                value={fields.summary} onChange={e => field("summary", e.target.value)} />
              <p>{[fields.credits.filter(person => person.role === "author").map(person => person.name).join(", "), fields.chapter, fields.date && Number.isFinite(Date.parse(fields.date)) ? new Date(fields.date).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }) : ""].filter(Boolean).join(" · ")}</p>
            </div>
            <ReportWriter initial={initial} id={id} change={change} onSave={onSave} connect={connect} onOutline={() => showOutline(true)} />
          </section>}
          {details && <section className={ui.paper}>
            <div className={ui.fields + " " + styles.details}>
              <h2>Report details</h2>
              {title}{summary}
              <ReportCredits initial={fields.credits} onChange={credits => field("credits", credits)} />
              <label>Team (optional)<input value={fields.chapter} maxLength={180}
                onChange={e => field("chapter", e.target.value)} /></label>
              <label>Publication date<input type="date" value={fields.date} onChange={e => field("date", e.target.value)} /></label>
              <label>Industry<select value={fields.industry} onChange={e => field("industry", e.target.value)}>
                <option value="">No industry</option>
                {INDUSTRIES.map(item => <option key={item.slug} value={item.slug}>{item.label}</option>)}
              </select></label>
              <label>Financial advisors<input value={fields.financialAdvisors} maxLength={2000} placeholder="Separate firms with commas"
                onChange={e => field("financialAdvisors", e.target.value)} /></label>
              <label>Legal advisors<input value={fields.legalAdvisors} maxLength={2000} placeholder="Separate firms with commas"
                onChange={e => field("legalAdvisors", e.target.value)} /></label>
              {props.fields.otherAdvisors && <label>Other advisors<input value={fields.otherAdvisors} maxLength={2000}
                onChange={e => field("otherAdvisors", e.target.value)} /></label>}
              <label className={ui.check}><input type="checkbox" checked={fields.featured}
                onChange={e => field("featured", e.target.checked)} />Feature on the homepage</label>
              <h3>Report cover</h3>
              {cover && <>
                <Image unoptimized width={126} height={168} src={cover.src} alt={cover.alt} />
                <label>Cover description<input maxLength={300} value={cover.alt} onChange={e => {
                  setCover({ ...cover, alt: e.target.value });
                  edit({ coverAlt: e.target.value });
                }} /></label>
              </>}
              <div className={ui.row}>
                <button onClick={() => showCover(true)}>{cover ? "Replace cover" : "Add cover"}</button>
                {cover && <button onClick={() => { setCover(undefined); edit({ removeCover: true }); }}>Remove cover</button>}
              </div>
            </div>
          </section>}
          <details className={ui.options}>
            <summary>Previous versions</summary>
            {!props.revisions.length && <p>No previous versions yet.</p>}
            {props.revisions.map(item => <div key={item.id} className={styles.revision}>
              <span>#{item.number} · {item.date} · {item.full ? "Full report" : "Article only"}</span>
              {item.compatible ? <button onClick={() => action("restore",
                "Open this version as a private draft? This replaces any unpublished edits. Readers will still see the current report.", item.id)}>
                Restore as draft
              </button> : <span>Different source PDF</span>}
            </div>)}
          </details>
          <details className={ui.options}><summary>More options</summary>
            {hasDraft ? <p>Publish or discard changes before taking this report offline.</p> :
              <button onClick={() => action("withdraw", "Take this report offline? Readers will no longer be able to open it.")}>Take report offline</button>}
          </details>
        </div>
      </div>
      {outline && <ReportDialog title="Contents" close={() => showOutline(false)}>
        <nav className={ui.outline}>{contents.length ? outlineList(contents) : "Add headings to create a contents list."}</nav>
      </ReportDialog>}
      {coverForm && <ReportDialog title="Choose a cover" close={() => { if (!busy) showCover(false); }}>
        <form className={ui.fields} onSubmit={e => { e.preventDefault(); upload(new FormData(e.currentTarget)); }}>
          <label>JPEG, PNG or WebP<input type="file" name="cover" accept="image/jpeg,image/png,image/webp" required /></label>
          <label>Describe the image<input name="alt" maxLength={300} required /></label>
          {error && <p role="alert">{error}</p>}
          <button className={ui.primary} disabled={busy}>{busy ? "Saving…" : "Use in draft"}</button>
        </form>
      </ReportDialog>}
      {edition && <dialog ref={dialog} className={styles.preview} aria-label="Report preview"
        onCancel={event => { event.preventDefault(); closePreview(); }}>
        <div className={styles.bar}>
          <button disabled={busy} onClick={closePreview}><ArrowLeft size={16} />{published ? "Edit report" : "Back to editing"}</button>
          {!published && version && <div role="group" className={styles.switcher}>
            <button aria-pressed={edition === "live"} disabled={busy} onClick={() => openPreview("live")}>Live</button>
            <button aria-pressed={edition === "draft"} disabled={busy} onClick={() => openPreview("draft")}>Draft</button>
          </div>}
          <div role="group" className={styles.devices + " " + styles.switcher}>
            <button aria-pressed={!phone} onClick={() => setPhone(false)}><Monitor size={16} />Desktop</button>
            <button aria-pressed={phone} onClick={() => setPhone(true)}><Smartphone size={16} />Phone</button>
          </div>
          {published ? <div role="status" className={ui.row}>
            {published.revision ? "Update published" : "Update undone"}
            {published.revision && <button disabled={busy} onClick={undo}>Undo</button>}
          </div> : version ? <button className={ui.primary} disabled={busy || edition !== "draft" || loaded !== src || !changes}
            onClick={publish}>{busy ? "Please wait…" : "Publish update"}</button> : <span className={styles.live}>Live</span>}
        </div>
        {loaded === src && edition === "draft" && <p className={styles.summary}>
          {changes ? "Changes to " + changes : "This draft matches the live report."}
        </p>}
        {error && <p role="alert" className={ui.alert}>{error}</p>}
        <iframe key={src} title="Report page" src={src} data-phone={phone} onLoad={e => {
          const marker = e.currentTarget.contentDocument?.querySelector("[data-preview-version]");
          if (marker && marker.getAttribute("data-preview-version") === previewKey) {
            setChanges(marker.getAttribute("data-changes") ?? "");
            setLoaded(src);
          } else {
            setLoaded("");
            setError("Reopen the preview to check this report. If someone changed the draft, reload the editor.");
          }
        }} />
      </dialog>}
    </div>
  </div>;
}
