"use client";

import { CloudOff, RefreshCw } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { codesOf, loadQueue, type QueuedAction } from "./offline-store";
import { dropBatch, refreshSnapshot, storage, useOnline, useQueue } from "./use-offline";

const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

/** Sends one waiting change with the batchId it was made with, so a second send changes nothing. */
function send(a: QueuedAction) {
  const gps = "gps" in a && a.gps ? { gps: a.gps } : {};
  const note = "note" in a && a.note ? { note: a.note } : {};
  if (a.kind === "condition") return api(`/api/logistics/assets/${a.code}/condition`, { method: "POST", body: { batchId: a.batchId, condition: a.condition, ...note, ...gps } });
  if (a.kind === "edit") return api(`/api/logistics/assets/${a.code}`, { method: "PATCH", body: a.changes });
  if (a.kind === "retire") return api(`/api/logistics/assets/${a.code}/retire`, { method: "POST", body: note });
  return api("/api/logistics/assets/moves", { method: "POST", body: { batchId: a.batchId, codes: a.codes, to: a.to, ...note, ...gps } });
}

/**
 * Mounted once around the logistics pages. Sends what waits on the phone when the network is back (in order, each
 * change once), keeps the offline copy of the pieces and places fresh, and says when something is waiting.
 */
export function OfflineSync({ onOfflinePage = false, copyAt, onlineHref }: {
  onOfflinePage?: boolean;
  /** On the offline page: when the copy was taken, and the real page to go back to once online. */
  copyAt?: string;
  onlineHref?: string;
}) {
  const t = useTranslations("App.logistics");
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const queue = useQueue();
  const online = useOnline();

  const flushing = React.useRef(false);
  const flush = React.useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    let sent = 0;
    const refused: string[] = [];
    try {
      for (const a of loadQueue(storage())) {
        const r = await send(a);
        if (retryLater(r)) break; // offline or signed out: keep the rest, in order, for later
        // ponytail: a change refused for good (piece retired since, another brand signed in on this phone) is dropped and named.
        if (r.ok || (a.kind === "retire" && (r.data as { code?: string } | null)?.code === "ALREADY_RETIRED")) sent++;
        else refused.push(...codesOf(a));
        dropBatch(a.batchId);
      }
    } finally {
      flushing.current = false;
    }
    if (!sent && !refused.length) return;
    toast(refused.length
      ? { tone: "error", text: t("offline.sentSome", { count: sent, codes: refused.join(", ") }) }
      : { text: t("offline.sent", { count: sent }) });
    router.refresh();
    void refreshSnapshot();
  }, [router, t, toast]);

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

  if (!onOfflinePage && queue.length === 0 && online) return null;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-border bg-warning-soft px-4 py-2 text-sm print:hidden">
      <span className="grid gap-0.5">
        <span className="flex items-center gap-2 font-medium text-warning">
          <CloudOff className="size-4 shrink-0" aria-hidden="true" />
          {queue.length > 0 ? t("offline.pending", { count: queue.length }) : online ? t("offline.backAgain") : t("offline.banner")}
        </span>
        {copyAt && <span className="text-muted-foreground">{t("offline.copyOf", { date: when.format(new Date(copyAt)) })}</span>}
      </span>
      <span className="flex flex-wrap gap-2">
        {queue.length > 0 && online && <Button size="sm" variant="outline" onClick={() => void flush()}><RefreshCw aria-hidden="true" />{t("offline.retry")}</Button>}
        {/* Full page loads on purpose: offline, the service worker answers with the copy kept on the phone. */}
        {!online && !onOfflinePage && <Button size="sm" variant="outline" asChild><a href="/offline/logistique">{t("offline.open")}</a></Button>}
        {online && onlineHref && <Button size="sm" asChild><a href={onlineHref}>{t("offline.backOnline")}</a></Button>}
      </span>
    </div>
  );
}
