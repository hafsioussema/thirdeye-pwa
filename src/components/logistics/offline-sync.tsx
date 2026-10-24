"use client";

import { CloudOff, RefreshCw } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { loadQueue } from "./offline-store";
import { useMove } from "./use-move";
import { dropBatch, refreshSnapshot, storage, useOnline, useQueue } from "./use-offline";

/**
 * Mounted once around the logistics pages. Sends what waits on the phone when the network is back (in order, each
 * change once), keeps the offline copy of the pieces and places fresh, and says when something is waiting.
 */
export function OfflineSync({ onOfflinePage = false }: { onOfflinePage?: boolean }) {
  const t = useTranslations("App.logistics");
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const doMove = useMove();
  const queue = useQueue();
  const online = useOnline();

  const flushing = React.useRef(false);
  const flush = React.useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const a of loadQueue(storage())) {
        if (a.kind === "condition") {
          const body = { batchId: a.batchId, condition: a.condition, ...(a.note && { note: a.note }), ...(a.gps && { gps: a.gps }) };
          const r = await api(`/api/logistics/assets/${a.code}/condition`, { method: "POST", body });
          if (retryLater(r)) break; // offline or signed out: keep the rest, in order, for later
          toast(r.ok ? { text: t("passport.conditionSaved", { condition: t(`condition.${a.condition}`) }) } : { tone: "error", text: t("offline.conditionFailed", { code: a.code }) });
        } else {
          const r = await doMove({ batchId: a.batchId, codes: a.codes, to: a.to, ...(a.note && { note: a.note }), ...(a.gps && { gps: a.gps }) }, a.label, { queue: false });
          if (r && "network" in r && r.network) break;
        }
        // ponytail: a piece refused for good (another brand signed in on this phone, piece retired) is dropped with a toast.
        dropBatch(a.batchId); // sent, or refused for good (the toast said so)
      }
      router.refresh();
    } finally {
      flushing.current = false;
    }
  }, [doMove, router, t, toast]);

  React.useEffect(() => {
    if (navigator.onLine && loadQueue(storage()).length) void flush();
    const back = () => void flush();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [flush]);

  // Each logistics page seen online refreshes the copy kept for offline use.
  React.useEffect(() => {
    if (navigator.onLine) void refreshSnapshot();
  }, [pathname]);

  if (queue.length === 0 && online) return null;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-warning-soft px-4 py-2 text-sm print:hidden">
      <span className="flex items-center gap-2 font-medium text-warning">
        <CloudOff className="size-4 shrink-0" aria-hidden="true" />
        {queue.length > 0 ? t("offline.pending", { count: queue.length }) : t("offline.banner")}
      </span>
      {queue.length > 0 && online && <Button size="sm" variant="outline" onClick={() => void flush()}><RefreshCw aria-hidden="true" />{t("offline.retry")}</Button>}
      {/* A full page load on purpose: offline, the service worker answers it with the copy kept on the phone. */}
      {!online && !onOfflinePage && <Button size="sm" variant="outline" asChild><a href="/offline/logistique">{t("offline.open")}</a></Button>}
    </div>
  );
}
