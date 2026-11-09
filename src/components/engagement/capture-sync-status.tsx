"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/lib/client/use-online";
import { CAPTURE_CHANGED, listCaptures } from "./capture-storage";
import { syncCapture } from "./capture-sync";

/** Also mounted outside capture: reconnecting on the dashboard sends the device's pending responses. */
export function CaptureSyncStatus() {
  const t = useTranslations("App.offline");
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const running = useRef(false);
  useEffect(() => {
    let live = true;
    const run = async () => {
      if (running.current) return;
      running.current = true;
      try {
        const sessions = await listCaptures();
        if (navigator.onLine) {
          let failed = false;
          for (const session of sessions.filter((s) => s.pending > 0)) {
            const result = await syncCapture(session.sessionId);
            if (result.error || result.wrongAccount) { failed = true; break; }
          }
          if (live) setFailed(failed);
        }
        const remaining = await listCaptures();
        if (live) setPending(remaining.reduce((n, s) => n + s.pending, 0));
      } catch { if (live) setFailed(true); }
      finally { running.current = false; }
    };
    const visible = () => { if (document.visibilityState === "visible") void run(); };
    const timer = setTimeout(() => void run(), 0);
    window.addEventListener("online", run);
    window.addEventListener(CAPTURE_CHANGED, run);
    document.addEventListener("visibilitychange", visible);
    return () => { live = false; clearTimeout(timer); window.removeEventListener("online", run); window.removeEventListener(CAPTURE_CHANGED, run); document.removeEventListener("visibilitychange", visible); };
  }, [attempt]);
  if (!pending && !failed) return null;
  return <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">
    <span>{failed ? t("syncFailed") : t("pending", { n: pending })}</span>
    {online && failed && <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>{t("retry")}</Button>}
  </div>;
}
