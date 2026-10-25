"use client";

import { CloudOff, RefreshCw, Wifi } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { codesOf, loadQueue, type QueuedAction } from "./offline-store";
import { dropBatch, refreshSnapshot, storage, useOnline, useQueue, useSnapshot } from "./use-offline";

/** Fired once the waiting changes are sent after the connection comes back (LogisticsFrame listens). */
export const BACK_ONLINE = "logistics:back-online";

const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

/** Sends one waiting change with the batchId it was made with, so a second send changes nothing. */
function send(a: QueuedAction) {
  const gps = "gps" in a && a.gps ? { gps: a.gps } : {};
  const note = "note" in a && a.note ? { note: a.note } : {};
  if (a.kind === "condition") return api(`/api/logistics/assets/${a.code}/condition`, { method: "POST", body: { batchId: a.batchId, condition: a.condition, ...note, ...gps } });
  if (a.kind === "edit") return api(`/api/logistics/assets/${a.code}`, { method: "PATCH", body: a.changes });
  if (a.kind === "retire") return api(`/api/logistics/assets/${a.code}/retire`, { method: "POST", body: note });
  if (a.kind === "pick") return api(`/api/logistics/orders/${a.orderId}/pick`, { method: "POST", body: { batchId: a.batchId, codes: a.codes, ...(a.remove && { remove: true }), ...(a.here && { here: true }) } });
  return api("/api/logistics/assets/moves", { method: "POST", body: { batchId: a.batchId, codes: a.codes, to: a.to, ...note, ...gps } });
}

/**
 * Mounted once around the logistics pages, online and on the offline page. Shows the connection like a social app does:
 * "Vous êtes hors ligne" while it is down, "De retour en ligne" in green for a moment when it comes back, then nothing.
 * Coming back it sends what waited on the phone (in order, each change once) on its own, then calls `onBack` (the
 * offline page uses it to return to the real page). It also keeps the offline copy fresh while online.
 */
export function OfflineSync({ onBack }: { onBack?: () => void }) {
  const t = useTranslations("App.logistics");
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const queue = useQueue();
  const online = useOnline();
  const copy = useSnapshot();
  const [back, setBack] = React.useState(false);
  const [stuck, setStuck] = React.useState(false); // online, but the server would not take the changes (signed out...)

  const flushing = React.useRef(false);
  const flush = React.useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    let sent = 0;
    let held = false;
    const refused: string[] = [];
    try {
      for (const a of loadQueue(storage())) {
        const r = await send(a);
        if (retryLater(r)) { held = true; break; } // offline or signed out: keep the rest, in order, for later
        // ponytail: a change refused for good (piece retired since, another brand signed in on this phone) is dropped and named.
        if (r.ok || (a.kind === "retire" && (r.data as { code?: string } | null)?.code === "ALREADY_RETIRED")) {
          sent++;
          // A picking scan is applied piece by piece: the server names those it would not take.
          if (a.kind === "pick") refused.push(...((r.data as { refused?: { code: string }[] }).refused ?? []).map((x) => x.code));
        } else refused.push(...codesOf(a));
        dropBatch(a.batchId);
      }
    } finally {
      flushing.current = false;
    }
    setStuck(held && navigator.onLine);
    if (!sent && !refused.length) return;
    toast(refused.length
      ? { tone: "error", text: t("offline.sentSome", { count: sent, codes: refused.join(", ") }) }
      : { text: t("offline.sent", { count: sent }) });
    router.refresh();
    void refreshSnapshot();
  }, [router, t, toast]);

  const onBackRef = React.useRef(onBack);
  React.useEffect(() => { onBackRef.current = onBack; }, [onBack]);
  React.useEffect(() => {
    if (navigator.onLine && loadQueue(storage()).length) void flush();
    const up = async () => {
      setBack(true);
      await flush();
      // Only now (changes sent) the online page can come back without showing an old state first.
      onBackRef.current?.();
      window.dispatchEvent(new Event(BACK_ONLINE));
    };
    const down = () => { setBack(false); setStuck(false); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, [flush]);

  // "De retour en ligne" stays a moment, then the pill goes away.
  React.useEffect(() => {
    if (!back) return;
    const timer = window.setTimeout(() => setBack(false), 3000);
    return () => window.clearTimeout(timer);
  }, [back]);

  // Each logistics page seen online refreshes the copy kept for offline use.
  React.useEffect(() => {
    if (navigator.onLine) void refreshSnapshot();
  }, [pathname]);

  const tone = !online ? "off" : back ? "back" : stuck && queue.length ? "stuck" : null;
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-30 flex justify-center px-4 print:hidden">
      {tone && (
        <div className={cn(
          "pointer-events-auto flex max-w-md items-center gap-3 rounded-pill border px-4 py-2 text-sm font-medium shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2",
          tone === "back" ? "border-success/30 bg-success-soft text-success" : "border-warning/30 bg-warning-soft text-warning",
        )}>
          {tone === "back" ? <Wifi className="size-4 shrink-0" aria-hidden="true" /> : <CloudOff className="size-4 shrink-0" aria-hidden="true" />}
          <span className="grid">
            <span>
              {tone === "off" ? t("offline.banner") : tone === "back" ? t("offline.backAgain") : t("offline.pending", { count: queue.length })}
              {tone !== "stuck" && queue.length > 0 && ` · ${t("offline.pending", { count: queue.length })}`}
            </span>
            {tone === "off" && copy && <span className="text-xs font-normal opacity-90">{t("offline.copyOf", { date: when.format(new Date(copy.at)) })}</span>}
          </span>
          {tone === "stuck" && <Button size="sm" variant="outline" onClick={() => void flush()}><RefreshCw aria-hidden="true" />{t("offline.retry")}</Button>}
        </div>
      )}
    </div>
  );
}
