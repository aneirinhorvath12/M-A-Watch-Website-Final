"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Upload, Plus, Trash2 } from "lucide-react";
import { isSafeArticleUrl, validateArticleBlocks } from "@/lib/article-block-validation";
import type { InsertBlock } from "@/lib/publications/editor-document";
import styles from "./report-studio.module.css";

export function ReportDialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className={styles.dialog} aria-label={title} ref={ref} onCancel={e => { e.preventDefault(); close(); }}>
    <div className={styles.dialogTop}><h2>{title}</h2><button type="button" aria-label="Close" onClick={close}><X size={20} /></button></div>
    {children}
  </dialog>;
}

export function ObjectDialog({ block, publicationId, close, save, remove, file }: {
  block: InsertBlock; publicationId: string; close: () => void; save: (block: InsertBlock) => void; remove?: () => void; file?: File;
}) {
  const [value, set] = useState(block);
  const [selected, select] = useState<File | undefined>(file);
  const [busy, pending] = useState(false);
  const [error, fail] = useState("");
  const name = value.type === "references" ? "references" : value.type;
  async function apply() {
    if (busy) return;
    let result = value;
    pending(true);
    try {
      if (result.type === "image" && selected) {
        const data = new FormData();
        data.append("image", selected);
        const response = await fetch("/api/admin/publications/" + publicationId + "/images", { method:"POST", body:data });
        const uploaded = await response.json() as {src?:string; error?:string; width:number; height:number};
        if (!response.ok || !uploaded.src) throw new Error(uploaded.error || "Choose a JPEG, PNG or WebP under 5 MB.");
        result = { ...result, src:uploaded.src, width:uploaded.width, height:uploaded.height };
      }
      if (result.type === "image" && !result.src) throw new Error("Choose an image first.");
      if (result.type === "references" && result.entries.some(e => !e.title.trim() || (e.href && !isSafeArticleUrl(e.href)))) throw new Error("Check each source has a title and any links are valid.");
      if (!validateArticleBlocks([result])) throw new Error("Check the entries and make sure each row has a label if required.");
      save(result);
    } catch (e) { fail(e instanceof Error ? e.message : "Could not save. Try again."); }
    finally { pending(false); }
  }
  return <ReportDialog title={(remove ? "Edit " : "Add ") + name} close={() => !busy && close()}>
    <form className={styles.fields} onSubmit={e => { e.preventDefault(); void apply(); }}>
      {value.type === "image" && <>
        {value.src && !selected && <figure style={{backgroundImage:"url(" + JSON.stringify(value.src) + ")"}} className={styles.thumb} />}
        <label className={styles.file}><Upload size={16} /> {selected?.name ?? (value.src ? "Choose a replacement" : "Choose an image")}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => select(e.target.files?.[0])} />
        </label>
        <label>Image description<textarea placeholder="What does the chart or image show?" value={value.alt} onChange={e=>set({...value,alt:e.target.value})}/></label>
        <label>Caption (optional)<input value={value.caption ?? ""} onChange={e=>set({...value,caption:e.target.value})}/></label>
      </>}
      {value.type === "table" && <>
        <label>Caption (optional)<input value={value.caption ?? ""} onChange={e=>set({...value,caption:e.target.value})}/></label>
        <div className={styles.gridWrap}><table><thead><tr>
          {value.headers.map((h,c)=><th key={c}><input aria-label={"Column " + (c+1)} placeholder="Heading" value={h} onChange={e=>set({...value,headers:value.headers.map((old,i)=>i===c?e.target.value:old)})}/>
            {value.headers.length>1 && <button type="button" aria-label={"Remove column " + (c+1)} onClick={()=>set({...value,headers:value.headers.filter((_,i)=>i!==c),rows:value.rows.map(r=>r.filter((_,i)=>i!==c))})}><Trash2 size={14}/></button>}</th>)}
        </tr></thead><tbody>
          {value.rows.map((row,r)=><tr key={r}>{row.map((cell,c)=><td key={c}><input aria-label={`Row ${r+1} column ${c+1}`} value={cell} onChange={e=>set({...value,rows:value.rows.map((old,i)=>i===r?old.map((v,j)=>j===c?e.target.value:v):old)})}/></td>)}
            <td><button type="button" aria-label={"Remove row "+(r+1)} onClick={()=>set({...value,rows:value.rows.filter((_,i)=>i!==r)})}><Trash2 size={15}/></button></td></tr>)}
        </tbody></table></div>
        <div className={styles.row}>
          <button type="button" onClick={()=>set({...value,rows:[...value.rows,value.headers.map(()=>"")]})}><Plus size={15}/> Row</button>
          <button type="button" onClick={()=>set({...value,headers:[...value.headers,""],rows:value.rows.map(r=>[...r,""])})}><Plus size={15}/> Column</button>
        </div>
        <label className={styles.check}><input type="checkbox" checked={!!value.rowHeaders} onChange={e=>set({...value,rowHeaders:e.target.checked})}/>First column contains row labels</label>
      </>}
      {value.type === "references" && <>
        <label>Heading<input value={value.title ?? "References"} onChange={e=>set({...value,title:e.target.value})}/></label>
        {value.entries.map((entry,i)=><fieldset key={i}><legend>Source {i+1}</legend>
          {(["label","title","href","detail"] as const).map(field=><label key={field}>{({label:"Number",title:"Title",href:"Link",detail:"Notes"})[field]}
            <input value={entry[field]??""} onChange={e=>set({...value,entries:value.entries.map((old,j)=>i===j?{...old,[field]:e.target.value || (field==="href"?undefined:"")}:old)})}/></label>)}
          <button type="button" onClick={()=>set({...value,entries:value.entries.filter((_,j)=>i!==j)})}>Remove source</button>
        </fieldset>)}
        <button type="button" onClick={()=>set({...value,entries:[...value.entries,{label:String(value.entries.length+1),title:""}]})}>Add source</button>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className={styles.foot}>
        {remove && <button type="button" disabled={busy} className={styles.danger} onClick={remove}>Remove {name}</button>}
        <button type="submit" disabled={busy} className={styles.primary}>{busy ? "Saving…" : remove ? "Apply changes" : "Insert " + name}</button>
      </div>
    </form>
  </ReportDialog>;
}
