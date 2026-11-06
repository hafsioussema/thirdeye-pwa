"use client";

import * as React from "react";
import { api } from "@/lib/client/api";
import { enqueue, flushQueue, MISSIONS_QUEUE_KEY, type QueuedAction, readQueue, sameAction } from "@/lib/teams/offline-queue";

// One queue for the whole page: the mission cards, the absence form and the sync banner read and change the same one.
const listeners = new Set<() => void>();
const storage = () => (typeof window === "undefined" ? null : window.localStorage);
let snapshot: QueuedAction[] = [];
let raw: string | null = null;
function current() {
  const now = storage()?.getItem(MISSIONS_QUEUE_KEY) ?? null;
  if (now !== raw) {
    raw = now;
    snapshot = readQueue(storage());
  }
  return snapshot;
}
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};
const EMPTY: QueuedAction[] = [];

/** An action before it is kept: any kind, without its id, its time given or now. */
type NewAction = QueuedAction extends infer A ? (A extends QueuedAction ? Omit<A, "id" | "at"> & { at?: string } : never) : never;

function subscribeOnline(l: () => void) {
  window.addEventListener("online", l);
  window.addEventListener("offline", l);
  return () => {
    window.removeEventListener("online", l);
    window.removeEventListener("offline", l);
  };
}

/** Whether the phone has a network now (true on the server). */
export function useOnline() {
  return React.useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/** The waiting actions, a way to add one, and to send them now. */
export function useMissionQueue() {
  const queue = React.useSyncExternalStore(subscribe, current, () => EMPTY);
  /** Keeps an action on the phone; false when the phone could not keep it (storage full or blocked). */
  const add = React.useCallback((action: NewAction): boolean => {
    const full = { ...action, id: crypto.randomUUID(), at: action.at ?? new Date().toISOString() } as QueuedAction;
    enqueue(storage(), full);
    notify();
    // Kept, or the same action was already waiting (a second check-in of the same mission is not added again).
    return readQueue(storage()).some((a) => a.id === full.id || sameAction(a, full));
  }, []);
  const flush = React.useCallback(async () => {
    const r = await flushQueue(storage(), (path, body, method) => api(path, { method, ...(body && { body }) }));
    notify();
    return r;
  }, []);
  return { queue, add, flush };
}

/** Logout on a shared phone: actions not sent yet go with the session. */
export function clearMissionsQueue() {
  try {
    storage()?.removeItem(MISSIONS_QUEUE_KEY);
  } catch {
    // nothing kept
  }
}
