"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import type { FullSnapshot as Snapshot } from "@/lib/logistics/delivery-schemas";
import { clearSnapshot, enqueue, parseQueue, parseSnapshot, QUEUE_KEY, removeBatch, saveSnapshot, SNAPSHOT_KEY, withQueue, type QueuedAction } from "./offline-store";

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

/** The copy kept on the phone with the waiting changes applied, as the offline pages show it. */
export function useOfflineData() {
  const snapshot = useSnapshot();
  const queue = useQueue();
  return React.useMemo(() => (snapshot ? withQueue(snapshot, queue) : null), [snapshot, queue]);
}

/**
 * When the connection comes back, the waiting changes leave the queue one by one before the fresh copy arrives: shown
 * live, a piece would flash back to its old state for a moment. This keeps showing what was on screen until the online
 * page takes over (the next drop shows live data again).
 */
export function useHeldOnReconnect<T>(value: T): T {
  const latest = React.useRef(value);
  React.useEffect(() => { latest.current = value; });
  const [held, setHeld] = React.useState<{ value: T } | null>(null);
  React.useEffect(() => {
    const up = () => setHeld({ value: latest.current });
    const down = () => setHeld(null);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);
  return held ? held.value : value;
}

const onlineSubscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
};
export const useOnline = () => React.useSyncExternalStore(onlineSubscribe, () => navigator.onLine, () => true);

/**
 * For what cannot wait on the phone (new pieces get their codes from the server, places need the address search): the
 * control stays where it is and, offline, says why it does nothing instead of failing later.
 */
export function useOnlineOnly() {
  const online = useOnline();
  const toast = useToast();
  const t = useTranslations("App.logistics.offline");
  return React.useCallback((fn: () => void) => (online ? fn() : toast({ tone: "error", text: t("needsNetwork") })), [online, t, toast]);
}

export function queueAction(action: QueuedAction) {
  enqueue(storage(), action);
  notify();
}

export function dropBatch(batchId: string) {
  removeBatch(storage(), batchId);
  notify();
}

/** Keeps the latest copy of the logistics pages on the phone, for the offline page. Quietly does nothing offline. */
export async function refreshSnapshot() {
  const r = await api<Snapshot>("/api/logistics/snapshot");
  if (!r.ok) return;
  saveSnapshot(storage(), r.data);
  notify();
}

/** At logout: the pieces and places kept for offline use are private. Changes still waiting stay, to be sent later. */
export function clearOfflineCopy() {
  clearSnapshot(storage());
  notify();
}
