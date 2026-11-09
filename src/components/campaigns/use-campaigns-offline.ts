"use client";

import * as React from "react";
import {
  CAMPAIGNS_QUEUE_KEY,
  CAMPAIGNS_SNAPSHOT_KEY,
  type CampaignsSnapshot,
  clearCampaignsOffline,
  enqueueExpense,
  parseQueue,
  parseSnapshot,
  type QueuedExpense,
  removeQueued,
  saveSnapshot,
  withQueue,
} from "./offline-store";
import { clearReceipts } from "./offline-receipts";

export const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

// Every component showing the copy or the queue re-reads it when this page changes it.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};

/** Reads a stored value, parsed once per change of the raw text (useSyncExternalStore needs a stable result). */
function useStoredValue<T>(key: string, parseRaw: (raw: string | null) => T, empty: T): T {
  const cache = React.useRef<{ raw: string | null; value: T } | null>(null);
  const get = React.useCallback(() => {
    const raw = storage()?.getItem(key) ?? null;
    if (cache.current?.raw !== raw) cache.current = { raw, value: parseRaw(raw) };
    return cache.current.value;
  }, [key, parseRaw]);
  return React.useSyncExternalStore(subscribe, get, () => empty);
}

const NO_QUEUE: QueuedExpense[] = [];
export const useCampaignsQueue = () => useStoredValue(CAMPAIGNS_QUEUE_KEY, parseQueue, NO_QUEUE);
export const useCampaignsSnapshot = () => useStoredValue(CAMPAIGNS_SNAPSHOT_KEY, parseSnapshot, null);

/** The copy with the waiting expenses applied, as the offline page shows it. */
export function useOfflineCampaigns() {
  const snapshot = useCampaignsSnapshot();
  const queue = useCampaignsQueue();
  return React.useMemo(() => (snapshot ? withQueue(snapshot, queue) : null), [snapshot, queue]);
}

export function saveCopy(snapshot: CampaignsSnapshot) {
  saveSnapshot(storage(), snapshot);
  notify();
}

export function queueExpense(e: QueuedExpense) {
  enqueueExpense(storage(), e);
  notify();
}

export function dropQueued(batchId: string) {
  removeQueued(storage(), batchId);
  notify();
}

/** At logout: the campaigns copy, the waiting expenses and their receipt photos must not outlive the session. */
export function clearCampaignsOfflineCopy() {
  clearCampaignsOffline(storage());
  void clearReceipts(); // best effort; anything left is cleared at the next sync (dropOrphanReceipts)
  notify();
}
