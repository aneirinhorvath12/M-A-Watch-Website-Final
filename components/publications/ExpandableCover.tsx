"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { PublicationCover, PublicationType } from "@/lib/publications/types";
import { ReportCover } from "./ReportCover";
import styles from "./report-cover.module.css";

export function ExpandableCover({ cover, type, privatePreview }: {
  cover: PublicationCover;
  type: PublicationType;
  privatePreview: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  return (
    <div className={styles.detail}>
      <button type="button" aria-label="Enlarge report cover" aria-haspopup="dialog"
        className={styles.enlarge} onClick={() => { setOpened(true); dialog.current?.showModal(); }}>
        <ReportCover cover={cover} type={type} privatePreview={privatePreview} placement="detail" />
        <span className={styles.zoom} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6M6 10h8m-4-4v8" />
          </svg>
        </span>
      </button>
      <dialog className={styles.dialog} ref={dialog} aria-label="Report cover"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <form method="dialog"><button type="submit">Close ×</button></form>
        {opened && <Image src={cover.src} alt={cover.alt} width={cover.width} height={cover.height}
          sizes="94vw" unoptimized={privatePreview} />}
      </dialog>
    </div>
  );
}
