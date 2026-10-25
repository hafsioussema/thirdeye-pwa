"use client";

import { CloudOff, CloudUpload, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/components/logistics/use-offline";
import { api, retryLater } from "@/lib/client/api";
import { loadQueue, type QueuedExpense } from "./offline-store";
import { dropQueued, storage, useCampaignsQueue } from "./use-campaigns-offline";

/** Sends one waiting expense with the batchId it was typed with, so a second send adds nothing. */
const send = (q: QueuedExpense) =>
  api(`/api/campaigns/${q.campaignId}/expenses`, {
    method: "POST",
    body: { category: q.category, label: q.label, amount: q.amount, spentOn: q.spentOn, batchId: q.batchId, ...(q.reference && { reference: q.reference }) },
  });

/**
 * Mounted on the campaign pages, online and on the offline page. Says when the phone is offline and how many expenses
 * wait; when the connection comes back it sends them on its own (in order, each once), then refreshes the page (or
 * calls `onBack`, the offline page uses it to return to the real page). Renders nothing when there is nothing to say.
 */
export function CampaignsOfflineSync({ onBack }: { onBack?: () => void }) {
  const t = useTranslations("Campaigns.offline");
  const router = useRouter();
  const queue = useCampaignsQueue();
  const online = useOnline();
  const [result, setResult] = React.useState<{ sent: number; refused: number } | null>(null);
  const [stuck, setStuck] = React.useState(false); // online, but the server would not take them (signed out...)
  const flushing = React.useRef(false);

  const flush = React.useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    let sent = 0;
    let refused = 0;
    let held = false;
    try {
      for (const q of loadQueue(storage())) {
        const r = await send(q);
        if (retryLater(r)) { held = true; break; } // offline or signed out: keep the rest, in order, for later
        if (r.ok) sent++;
        else refused++; // refused for good (campaign archived or deleted since): dropped and counted
        dropQueued(q.batchId);
      }
    } finally {
      flushing.current = false;
    }
    setStuck(held);
    if (sent || refused) {
      setResult({ sent, refused });
      if (onBack) onBack();
      else router.refresh();
    }
  }, [onBack, router]);

  React.useEffect(() => {
    if (online && queue.length) void flush();
  }, [online, queue.length, flush]);

  if (!online) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-md border border-warning bg-warning-soft px-4 py-2.5 text-sm text-warning">
        <CloudOff className="size-4 shrink-0" aria-hidden="true" />
        {queue.length ? t("offlineWaiting", { count: queue.length }) : t("offline")}
      </p>
    );
  }
  if (queue.length && stuck) {
    return (
      <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning bg-warning-soft px-4 py-2 text-sm text-warning">
        <span className="flex items-center gap-2"><CloudUpload className="size-4 shrink-0" aria-hidden="true" />{t("stuck", { count: queue.length })}</span>
        <Button variant="outline" size="sm" onClick={() => void flush()}><RefreshCw />{t("retry")}</Button>
      </div>
    );
  }
  if (result) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-md border border-success bg-success-soft px-4 py-2.5 text-sm text-success">
        <CloudUpload className="size-4 shrink-0" aria-hidden="true" />
        {t("sent", { count: result.sent })}{result.refused ? ` ${t("refused", { count: result.refused })}` : ""}
      </p>
    );
  }
  return null;
}
