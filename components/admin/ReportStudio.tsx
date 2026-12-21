"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CloudCheck, FileText, ChevronRight, ExternalLink, RotateCw } from "lucide-react";
import { validateArticleBlocks } from "@/lib/article-block-validation";
import type { PublicationWarning } from "@/lib/publication-warnings";
import { reportContents, type ContentsItem } from "@/lib/publications/contents";
import { reviewTasks } from "@/lib/publications/review-tasks";
import type { ArticleBlock } from "@/lib/publications/types";
import { usePublicationEditSession } from "./PublicationEditSession";
import { ReportDialog } from "./ReportDialog";
import { ReportWriter } from "./ReportWriter";
import styles from "./report-studio.module.css";

type Props = {
  id: string; title: string; initial: ArticleBlock[];
  warnings: PublicationWarning[]; status: string; markets: boolean; clean: boolean; webImport?: boolean;
  scheduled: string;
};
type Jump = (id: string, edit?: boolean) => void;

export function ReportStudio({id, title, initial, warnings, status, markets, clean, scheduled, webImport}:Props) {
  const [startingBody] = useState(initial);
  const [blocks,setBlocks] = useState(initial);
  const [phase,setPhase] = useState(status);
  const [saveState,setSaveState] = useState<"saved"|"waiting"|"saving"|"error">("saved");
  const [error,fail] = useState("");
  const [checks,showChecks] = useState(false);
  const [outline,showOutline] = useState(false);
  const [busy,working] = useState(false);
  const [confirmed,confirm] = useState(false);
  const [when,schedule] = useState(scheduled);
  const [later,setLater] = useState(!!scheduled);
  const [reviewed,setReviewed] = useState(false);
  const jump = useRef<Jump>(()=>{});
  const connect = useCallback((fn:Jump)=>{jump.current=fn;},[]);
  const { currentVersion, recordVersion, busy: formBusy } = usePublicationEditSession()!;
  const pending = useRef<ArticleBlock[] | null>(null);
  const saving = useRef(false);
  const afterSave = useRef<(() => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const tasks = reviewTasks(reviewed?[]:warnings,blocks);
  const missingImages = tasks.some(t=>t.image);
  const needsReview = !markets && (phase === "draft" || (!reviewed && warnings.length>0));
  const source = "/api/files/publications/" + id + "/source";
  const preview = "/preview/publications/" + id;
  const editable = !markets && ["draft","review"].includes(phase);

  const patch = useCallback(async (intent:string, data: Record<string,string>={})=>{
    const response = await fetch("/api/admin/publications/"+id,{
      method:"PATCH",headers:{"Content-Type":"application/json",Accept:"application/json"},
      body:JSON.stringify({intent,...data,expectedVersion:currentVersion()}),
    });
    const result = await response.json() as {version:number;status:string;error?:string};
    if(!response.ok || typeof result.version !== "number") throw new Error(result.error || "Could not save. Check your connection and try again.");
    recordVersion(result.version);
    setPhase(result.status);
  },[id,currentVersion,recordVersion]);

  const save = useCallback(async ()=>{
    if(saving.current || !pending.current)return;
    clearTimeout(timer.current);
    saving.current=true;
    setSaveState("saving");
    fail("");
    try {
      while (pending.current) {
        const next: ArticleBlock[] = pending.current;
        if (!validateArticleBlocks(next)) throw new Error("Check your links, table labels and image descriptions before saving.");
        await patch("save",{webBody:JSON.stringify(next)});
        if(pending.current===next)pending.current=null;
      }
      setSaveState("saved");
      afterSave.current?.();
    } catch(e) {
      setSaveState("error");
      fail(e instanceof Error?e.message:"Your draft is still open. Check your connection and save again.");
    } finally {saving.current=false;afterSave.current=null;}
  },[patch]);

  const change = useCallback((next:ArticleBlock[])=>{
    pending.current=next;
    setBlocks(next);
    confirm(false);
    setSaveState("waiting");
    clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>void save(),2000);
  },[save]);

  useEffect(()=>{
    function warn(e:BeforeUnloadEvent) {
      if(!pending.current)return;
      e.preventDefault();
      e.returnValue="";
    }
    function guard(e:Event) {
      if(!pending.current || !(e.target instanceof Element)) return;
      const anchor=e.target.closest("a[href]");
      const form=e.target;
      if(anchor instanceof HTMLAnchorElement && anchor.target!=="_blank" && anchor.origin===location.origin && !anchor.closest('[contenteditable]')) {
        afterSave.current=anchor.hasAttribute("data-report-view") ? ()=>anchor.click() : ()=>window.location.assign(anchor.href);
      } else if(e.type==="submit" && form instanceof HTMLFormElement && !form.closest("dialog")) {
        afterSave.current=()=>form.requestSubmit();
      } else return;
      e.preventDefault(); e.stopPropagation(); void save();
    }
    window.addEventListener("beforeunload",warn);
    document.addEventListener("click",guard,true);
    document.addEventListener("submit",guard,true);
    return ()=>{
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload",warn);
      document.removeEventListener("click",guard,true);
      document.removeEventListener("submit",guard,true);
    };
  },[save]);

  async function advance() {
    if(busy||pending.current||!clean||missingImages)return;
    working(true); fail("");
    try {
      if(needsReview){
        if(warnings.length&&!reviewed){await patch("acknowledge_warnings");setReviewed(true);}
        await patch("review");
        confirm(false);
      } else {
        if(later) await patch("schedule",{scheduledAt:when});
        else await patch("publish");
        window.location.reload();
      }
    }catch(e){fail(e instanceof Error?e.message:"Could not update the report. Try again.");}
    finally{working(false);}
  }
  function go(key:string,edit=false){
    showOutline(false);showChecks(false);
    requestAnimationFrame(()=>jump.current(key,edit));
  }
  function outlineList(items:ContentsItem[]){
    return <ol>{items.map(item=><li key={item.id}>
      <button onClick={()=>go(item.id)}>{item.text}</button>
      {item.children.length>0 && outlineList(item.children)}
    </li>)}</ol>;
  }
  const tree=outline ? reportContents(blocks):[];
  const ready=saveState==="saved";
  return <div className={styles.studio} inert={formBusy}>
    <div className={styles.actions}>
      <div className={styles.row}>
        {editable && <button disabled={ready||saveState==="saving"} onClick={()=>void save()} aria-live="polite">
          {ready?<CloudCheck size={17}/>:<RotateCw size={15}/>}
          {ready?"Saved":saveState==="saving"?"Saving…":saveState==="error"?"Retry save":"Save now"}
        </button>}
        {clean && !webImport && <a href={source} target="_blank" rel="noreferrer"><FileText size={16}/> Original PDF</a>}
      </div>
      <div className={styles.row}>
        {ready && <a href={preview} target="_blank" rel="noreferrer">Preview <ExternalLink size={15}/></a>}
        <button className={styles.primary} disabled={!ready||!clean} onClick={()=>{fail("");showChecks(true);}}>
          {needsReview ? "Review & publish" : "Publish"} <ChevronRight size={16}/>
        </button>
      </div>
    </div>
    {!clean && <p className={styles.alert}>The PDF must pass its security check before you can publish.</p>}
    {error&&!checks&&<p className={styles.alert} role="alert">{error}</p>}
    {editable ? <>
      <div className={styles.context}>
        <span>Click in the article to edit. Changes save automatically.</span>
        {tasks.length>0 && <button disabled={!ready} onClick={()=>showChecks(true)}>{tasks.length} {tasks.length===1?"item":"items"} to check</button>}
      </div>
      <section className={styles.paper}>
        <ReportWriter initial={startingBody} id={id} change={change} onSave={save} connect={connect} onOutline={()=>showOutline(true)} />
      </section>
    </> : <div className={styles.empty}>
      <FileText size={36}/><h2>{markets?"Your newsletter is a PDF":"Scheduled for publication"}</h2>
      <p>{markets?"Open the original PDF to check it, then publish when ready.":"Move the report back to draft under More options to edit it."}</p>
    </div>}
    {outline && <ReportDialog title="Contents" close={()=>showOutline(false)}>
      <nav className={styles.outline}>{tree.length?outlineList(tree):"Click a line and choose Title 1, Title 2 or Title 3 to add it here."}</nav>
    </ReportDialog>}
    {checks && <ReportDialog title={needsReview?"Check your report":"Publish report"} close={()=>!busy&&showChecks(false)}>
      <div className={styles.fields}>
        {needsReview ? <>
          {webImport ? <p>Check the author credits, headings, tables and links against the archived article.</p> : <p>Compare the article with the <a href={source} target="_blank" rel="noreferrer">original PDF</a>. Finish your checks here before publishing.</p>}
          {tasks.map((task,i)=>{
            const target=blocks.find(b=>b.id===task.blockId)?.id || (task.page && blocks.find(b=>b.id.startsWith("adobe-")&&Number(b.id.split("-")[2])===task.page)?.id);
            return <div className={styles.task} key={i}>
              <strong>{task.page?"Page "+task.page+" · ":""}{task.title}{task.count>1?" ("+task.count+")":""}</strong>
              <p>{task.help}</p>
              <div className={styles.row}>
                {target && <button onClick={()=>go(target,task.image)}>{task.image?"Add description":"Go to article"}</button>}
                {task.page && <a target="_blank" rel="noreferrer" href={source+"#page="+task.page}>PDF page {task.page} <ExternalLink size={13}/></a>}
              </div>
            </div>;
          })}
          {missingImages ? <p className={styles.alert}>Add the missing image descriptions to finish your review.</p> :
            <label className={styles.check}><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>I’ve checked the article against the {webImport ? "archive" : "PDF"}{tasks.length ? " and fixed any issues" : ""}.</label>}
        </> : <>
          <h3>{title}</h3>
          <p>{later?"The report will go live at the time you choose.":webImport?"Publishing makes this article visible to everyone.":"Publishing makes the report and its PDF visible to everyone."}</p>
          <a target="_blank" rel="noreferrer" href={preview}>View the saved preview <ExternalLink size={14}/></a>
          <label className={styles.check}><input type="checkbox" checked={later} onChange={e=>setLater(e.target.checked)}/>Schedule for later</label>
          {later && <label>Publish at (London time)<input type="datetime-local" value={when} onChange={e=>schedule(e.target.value)}/></label>}
        </>}
        {error&&<p className={styles.alert} role="alert">{error}</p>}
        <div className={styles.foot}>
          <button disabled={busy} onClick={()=>showChecks(false)}>{editable?"Back to editing":"Cancel"}</button>
          <button className={styles.primary} disabled={busy||missingImages||(needsReview?!confirmed:later&&!when)} onClick={()=>void advance()}>
            <Check size={16}/>{busy?"Saving…":needsReview?"Finish review":later?"Schedule publication":"Publish now"}
          </button>
        </div>
      </div>
    </ReportDialog>}
  </div>;
}
