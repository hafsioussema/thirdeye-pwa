"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import type { AssetStatus } from "@/lib/logistics/schemas";
import { queueAction, refreshSnapshot } from "./use-offline";

export type MoveRequest = {
  codes: string[];
  to: { status: AssetStatus; placeId?: string };
  note?: string;
  gps?: { lat: number; lng: number; accuracy?: number };
  /** Chosen by the caller when it may re-send the same session (offline queue); a new one otherwise. */
  batchId?: string;
};
export type MoveResult = { batchId: string; moved: unknown[]; notFound: string[]; retired: string[]; alreadyApplied: boolean };

/**
 * Move pieces, then say so in a toast with "Annuler" (undoes the whole session within 15 minutes), and refresh the
 * page. Without a network the move waits on the phone (same batchId) and is sent when it is back, see OfflineSync.
 * Returns the API result, `{ network: true }` when it was kept for later, or null when it failed (a toast says why).
 */
export function useMove() {
  const t = useTranslations("App.logistics.toast");
  const toast = useToast();
  const router = useRouter();

  const undo = React.useCallback(async (batchId: string) => {
    const r = await api<{ reverted: unknown[]; skipped: string[] }>(`/api/logistics/assets/moves/${batchId}/undo`, { method: "POST" });
    if (!r.ok) return toast({ tone: "error", text: (r.data as { code?: string } | null)?.code === "UNDO_EXPIRED" ? t("undoExpired") : t("undoError") });
    toast({ text: r.data.skipped.length ? t("undonePartly", { count: r.data.reverted.length, skipped: r.data.skipped.length }) : t("undone", { count: r.data.reverted.length }) });
    router.refresh();
  }, [router, t, toast]);

  /** `queue: false` when sending what already waits in the queue (it stays there, in order, on a network failure). */
  return React.useCallback(async (req: MoveRequest, destinationLabel: string, { queue = true } = {}): Promise<(MoveResult & { network?: false }) | { network: true } | null> => {
    const batchId = req.batchId ?? crypto.randomUUID();
    const r = await api<MoveResult>("/api/logistics/assets/moves", { method: "POST", body: { ...req, batchId } });
    if (!r.ok) {
      if (retryLater(r)) {
        if (queue) {
          queueAction({ kind: "move", ...req, batchId, label: destinationLabel, at: new Date().toISOString() });
          toast({ text: t("queued") });
        }
        return { network: true };
      }
      toast({ tone: "error", text: t("moveError") });
      return null;
    }
    const { moved, notFound, retired } = r.data;
    const extra = notFound.length + retired.length;
    toast({
      text: extra ? t("movedSome", { count: moved.length, place: destinationLabel, skipped: extra }) : t("moved", { count: moved.length, place: destinationLabel }),
      action: moved.length && !r.data.alreadyApplied ? { label: t("undo"), run: () => undo(r.data.batchId) } : undefined,
    });
    router.refresh();
    void refreshSnapshot();
    return r.data;
  }, [router, t, toast, undo]);
}
