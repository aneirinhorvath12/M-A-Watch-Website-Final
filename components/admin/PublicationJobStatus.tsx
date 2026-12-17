"use client";
import { useEffect } from "react";
import { Check, LoaderCircle, FileText } from "lucide-react";
import styles from "./report-studio.module.css";

export function PublicationJobStatus({publicationId, initialStatus, markets}: {
  publicationId:string; initialStatus:string; markets:boolean;
}) {
  useEffect(()=>{
    const controller=new AbortController();
    let active=false;
    async function check(){
      if(active || document.hidden)return;
      active=true;
      try {
        const response=await fetch("/api/admin/publications/"+encodeURIComponent(publicationId),{
          cache:"no-store",signal:controller.signal,headers:{Accept:"application/json"},
        });
        if(!response.ok)return;
        const { publication }=await response.json() as {publication?:{status:string}};
        if(publication?.status && publication.status!==initialStatus && !controller.signal.aborted) window.location.reload();
      } catch { /* The next check retries when connectivity returns. */ }
      finally { active=false; }
    }
    const timer=window.setInterval(check,15000);
    document.addEventListener("visibilitychange",check);
    return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",check);};
  },[initialStatus,publicationId]);
  const scan=initialStatus==="uploaded";
  const steps=markets?["PDF uploaded","Security check","Ready to publish"]:["PDF uploaded","Security check","Create article","Ready to edit"];
  const current=scan?1:2;
  return <section className={styles.processing} role="status">
    <FileText size={34} />
    <h2>{scan?"Checking your PDF":"Creating your article"}</h2>
    <p>{markets?"Your newsletter will be ready once the file passes its check.":"The editable article will open here automatically. Allow about 15 minutes."} You can close this page and return from Publications.</p>
    <ol>{steps.map((step,i)=><li key={step} aria-current={i===current?"step":undefined}>
      {i<current?<Check size={18}/>:i===current?<LoaderCircle className={styles.spin} size={18}/>:<span>{i+1}</span>}{step}</li>)}</ol>
  </section>;
}
