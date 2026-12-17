"use client";
import { useState, type FormEvent } from "react";
import { FileUp, FileCheck2 } from "lucide-react";
import styles from "./report-studio.module.css";

export function UploadReport({today}:{today:string}){
  const [file,select]=useState<File>();
  const [title,name]=useState("");
  const [type,choose]=useState("strategic");
  const [error,fail]=useState("");
  const [busy,working]=useState(false);
  function pick(next?:File){
    if(!next||busy)return;
    fail("");
    if(!/\.pdf$/i.test(next.name)||next.size>30*1024*1024){fail("Choose a PDF under 30 MB.");select(undefined);return;}
    const stem=(s:string)=>s.replace(/\.pdf$/i,"").replace(/[_-]+/g," ").trim().slice(0,220);
    if(!title||title===stem(file?.name??""))name(stem(next.name));
    select(next);
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!file||busy)return;
    const data=new FormData(event.currentTarget);
    data.set("sourcePdf",file);
    working(true);fail("");
    try {
      const response=await fetch("/api/admin/publications",{method:"POST",body:data,headers:{Accept:"application/json"}});
      const result=await response.json() as {id?:string; error?:string; fields?:Record<string,string>};
      if(!response.ok||!result.id)throw new Error(response.status===409?"That title is already in use. Choose a different one.":Object.values(result.fields??{})[0]||result.error||"Check the PDF and try again.");
      window.location.assign("/admin/publications/"+encodeURIComponent(result.id));
    } catch(e){fail(e instanceof Error?e.message:"Check your connection and try again.");working(false);}
  }
  return <form onSubmit={submit} className={styles.upload}>
    <label className={styles.drop} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(e.dataTransfer.files[0]);}}>
      {file?<FileCheck2 size={32}/>:<FileUp size={32}/>}
      <strong>{file?file.name:"Drop a PDF here or choose a file"}</strong>
      <span>{file?"Choose a different PDF":"Up to 30 MB"}</span>
      <input aria-label="Choose a PDF" type="file" accept="application/pdf,.pdf" onChange={e=>pick(e.target.files?.[0])}/>
    </label>
    <div className={styles.fields}>
      <label>Title<input name="title" required minLength={3} maxLength={220} value={title} onChange={e=>name(e.target.value)} placeholder="Report title"/></label>
      <label>Publication type<select name="type" value={type} onChange={e=>choose(e.target.value)}>
        <option value="strategic">Strategic deal report</option><option value="legal">Legal report</option><option value="markets">Markets newsletter</option>
      </select></label>
      <input type="hidden" name="publicationDate" value={today}/>
      <p>{type==="markets"?"Newsletters stay in PDF format.":"We’ll check your PDF and create a private article you can edit."} You can add authors, dates and a cover in Report details.</p>
      {error&&<p role="alert">{error}</p>}
      <button className={styles.primary} disabled={!file||busy}>{busy?"Uploading…":type==="markets"?"Upload newsletter":"Upload and create draft"}</button>
    </div>
  </form>;
}
