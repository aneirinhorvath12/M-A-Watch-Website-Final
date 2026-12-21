"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { CREDIT_ROLES, MAX_CREDITS, type Credit } from "@/lib/publications/credits";
import styles from "./report-credits.module.css";

type Props = { initial: Credit[]; onChange?: (value: Credit[]) => void };

function blank(): Credit {
  return { role: "author", name: "" };
}

export function ReportCredits({ initial, onChange }: Props) {
  const [rows, setRows] = useState(() => (initial.length ? initial : [blank()]).map((credit, key) => ({ credit, key })));
  const counter = useRef(rows.length);
  const list = useRef<HTMLDivElement>(null);

  function values(items: typeof rows) {
    return items.flatMap(({ credit }) => {
      if (!credit.name.trim()) return [];
      const { name, role, chapter } = credit;
      return [{ name, role, ...(role === "president" && chapter?.trim() ? { chapter } : {}) }];
    });
  }

  function update(items: typeof rows) {
    setRows(items);
    onChange?.(values(items));
  }

  function change(key: number, patch: Partial<Credit>) {
    update(rows.map(row => row.key === key ? { key, credit: { ...row.credit, ...patch } } : row));
  }

  function add() {
    setRows([...rows, { credit: blank(), key: counter.current++ }]);
    requestAnimationFrame(() => list.current?.lastElementChild?.querySelector("input")?.focus());
  }

  return <section className={styles.credits} aria-label="Credits">
    <h3>Credits</h3>
    <div className={styles.list} ref={list}>
      {rows.map(({ credit, key }, index) => (
        <div className={styles.person} key={key}>
          <input aria-label={"Name " + (index + 1)} placeholder="Full name" autoComplete="off"
            maxLength={254} value={credit.name} onChange={e => change(key, { name: e.target.value })} />
          <select aria-label={"Role " + (index + 1)} value={credit.role}
            onChange={e => change(key, { role: e.target.value as Credit["role"] })}>
            {Object.entries(CREDIT_ROLES).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
          </select>
          <button type="button" aria-label={"Remove credit " + (index + 1)}
            onClick={() => update(rows.filter(row => row.key !== key))}><X size={16} /></button>
          {credit.role === "president" && <input className={styles.chapter}
            aria-label={"Chapter " + (index + 1)} placeholder="University or chapter (optional)" maxLength={180}
            value={credit.chapter ?? ""} onChange={e => change(key, { chapter: e.target.value })} />}
        </div>
      ))}
    </div>
    {!onChange && <input type="hidden" name="credits" value={JSON.stringify(values(rows))} />}
    {rows.length < MAX_CREDITS && <button type="button" onClick={add}><Plus size={15} /> Add credit</button>}
  </section>;
}
