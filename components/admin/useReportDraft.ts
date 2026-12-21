import { useCallback, useEffect, useRef, useState } from "react";

type Edits = Record<string, unknown>;
type Result = { version?: string; revision?: string; base?: number; cover?: { src: string; alt: string }; error?: string };

export function useReportDraft(id: string, base: number, initialVersion: string | null) {
  const [version, setVersion] = useState(initialVersion);
  const current = useRef(initialVersion);
  const pending = useRef<Edits>({});
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [state, setState] = useState<"saved" | "saving" | "error">("saved");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (action: string, data: Edits = {}, upload?: FormData) => {
    if (upload) {
      upload.set("base", String(base));
      upload.set("version", current.current ?? "");
    }
    const response = await fetch("/api/admin/publications/" + id + (upload ? "/cover" : "/draft"), {
      method: "POST", headers: upload ? {} : { "Content-Type": "application/json" },
      body: upload ?? JSON.stringify({ action, base, version: current.current, ...data }),
    });
    const result = await response.json().catch(() => {
      throw new Error("We couldn’t confirm the change. Check your connection and try again.");
    }) as Result;
    if (!response.ok) throw new Error(result.error || "Could not save your changes.");
    if (result.version) {
      current.current = result.version;
      setVersion(result.version);
    }
    return result;
  }, [id, base]);

  // Serialize saves. If typing continues during a request, the next patch
  // uses its returned version and never replaces edits made in the meantime.
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (inFlight.current) return inFlight.current;
    if (!Object.keys(pending.current).length) return Promise.resolve(true);
    setState("saving");
    setError("");
    inFlight.current = (async () => {
      while (Object.keys(pending.current).length) {
        const edits = pending.current;
        pending.current = {};
        try {
          await request("save", { edits });
        } catch (e) {
          pending.current = { ...edits, ...pending.current };
          setState("error");
          setError(e instanceof Error ? e.message : "Could not save. Check your connection.");
          return false;
        }
      }
      setState("saved");
      return true;
    })().finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, [request]);

  const edit = useCallback((edits: Edits) => {
    if (edits.removeCover) delete pending.current.coverAlt;
    Object.assign(pending.current, edits);
    setState("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 650);
  }, [flush]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (inFlight.current || Object.keys(pending.current).length) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const leave = (e: MouseEvent) => {
      const a = e.target instanceof Element && e.target.closest("a");
      if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || e.defaultPrevented ||
          (!inFlight.current && !Object.keys(pending.current).length)) return;
      e.preventDefault();
      e.stopPropagation();
      void flush().then(ok => { if (ok) window.location.assign(a.href); });
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", leave, true);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", leave, true);
    };
  }, [flush]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (await flush()) await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return { version, state, error, busy, run, request, edit, flush, setError };
}
