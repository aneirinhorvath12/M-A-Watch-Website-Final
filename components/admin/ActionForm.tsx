"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import styles from "./admin.module.css";

const subscribe = () => () => {};

type ActionFormProps = {
  action: string;
  method?: "POST" | "PATCH" | "DELETE";
  mode?: "json" | "form-data" | "cover";
  submitLabel: string;
  pendingLabel?: string;
  confirmation?: string;
  redirectTo?: string;
  className?: string;
  buttonTone?: "primary" | "secondary" | "danger" | "quiet";
  children?: ReactNode;
  onSuccessMessage?: string;
};

function buttonClass(tone: ActionFormProps["buttonTone"]): string {
  if (tone === "secondary") return styles.buttonSecondary;
  if (tone === "danger") return styles.buttonDanger;
  if (tone === "quiet") return styles.buttonQuiet;
  return styles.button;
}

export function ActionForm({
  action,
  method = "POST",
  mode = "json",
  submitLabel,
  pendingLabel = "Saving…",
  confirmation,
  redirectTo,
  className,
  buttonTone = "primary",
  children,
  onSuccessMessage = "Saved.",
}: ActionFormProps) {
  const router = useRouter();
  // A native submission before hydration would put the form fields in the URL.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const statusId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (confirmation && !window.confirm(confirmation)) return;
    setPending(true);
    setMessage("");
    setError("");

    const formData = new FormData(event.currentTarget);
    const init: RequestInit = { method, headers: { Accept: "application/json" } };
    if (mode === "cover" || mode === "form-data") {
      const file = formData.get("cover");
      if (mode === "cover" && file instanceof File) {
        try {
          const { makeCoverCard } = await import("@/lib/cover-thumbnail");
          const card = await makeCoverCard(file);
          if (card) formData.set("card", card, "preview");
        } catch {
          // An unsupported browser can still upload the original.
        }
      }
      init.body = formData;
    } else {
      const payload: Record<string, FormDataEntryValue | FormDataEntryValue[]> = {};
      for (const [key, value] of formData.entries()) {
        const current = payload[key];
        payload[key] = current === undefined ? value : Array.isArray(current) ? [...current, value] : [current, value];
      }
      init.headers = { ...init.headers, "Content-Type": "application/json" };
      init.body = JSON.stringify(payload);
    }

    try {
      const response = await fetch(action, init);
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirect?: string;
        message?: string;
      };
      if (!response.ok) throw new Error(result.error || "The change could not be saved.");
      setMessage(result.message || onSuccessMessage);
      const target = result.redirect || redirectTo;
      if (target) router.push(target);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change could not be saved.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form aria-busy={pending} aria-describedby={statusId} className={className} onSubmit={submit}>
      {children}
      <button type="submit" className={buttonClass(buttonTone)} disabled={!ready || pending}>
        {pending ? pendingLabel : submitLabel}
      </button>
      <div
        className={`${styles.formStatus} ${error ? styles.formStatusError : ""}`}
        id={statusId}
        role="status"
        aria-atomic="true"
        aria-live="polite"
      >
        {error || message || (pending ? pendingLabel : "")}
      </div>
    </form>
  );
}
