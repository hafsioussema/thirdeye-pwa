"use client";

import * as React from "react";
import { api } from "@/lib/client/api";
import type { Asset, Place } from "@/lib/logistics/schemas";
import { clearSnapshot, enqueue, parseQueue, parseSnapshot, QUEUE_KEY, removeBatch, saveSnapshot, SNAPSHOT_KEY, type QueuedAction } from "./offline-store";

export const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

// Every component showing the queue or the snapshot re-reads it when this page changes it.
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

const NO_QUEUE: QueuedAction[] = [];
export const useQueue = () => useStoredValue(QUEUE_KEY, parseQueue, NO_QUEUE);
export const useSnapshot = () => useStoredValue(SNAPSHOT_KEY, parseSnapshot, null);

const onlineSubscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
};
export const useOnline = () => React.useSyncExternalStore(onlineSubscribe, () => navigator.onLine, () => true);

export function queueAction(action: QueuedAction) {
  enqueue(storage(), action);
  notify();
}

export function dropBatch(batchId: string) {
  removeBatch(storage(), batchId);
  notify();
}

/** Keeps the latest pieces and places on the phone, for the offline page. Quietly does nothing offline. */
export async function refreshSnapshot() {
  // ponytail: the list API returns the latest 200 pieces; page through it if a brand ever has more.
  const [assets, places] = await Promise.all([api<Asset[]>("/api/logistics/assets"), api<Place[]>("/api/logistics/places")]);
  if (!assets.ok || !places.ok) return;
  saveSnapshot(storage(), { at: new Date().toISOString(), assets: assets.data, places: places.data });
  notify();
}

/** At logout: the pieces and places kept for offline use are private. Changes still waiting stay, to be sent later. */
export function clearOfflineCopy() {
  clearSnapshot(storage());
  notify();
}
