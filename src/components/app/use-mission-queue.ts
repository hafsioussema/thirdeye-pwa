"use client";

import * as React from "react";
import { api } from "@/lib/client/api";
import { enqueue, flushQueue, MISSIONS_QUEUE_KEY, type QueuedAction, readQueue } from "@/lib/teams/offline-queue";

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
  const add = React.useCallback((action: Omit<QueuedAction, "id" | "at"> & { at?: string }) => {
    enqueue(storage(), { ...action, id: crypto.randomUUID(), at: action.at ?? new Date().toISOString() } as QueuedAction);
    notify();
  }, []);
  const flush = React.useCallback(async () => {
    const r = await flushQueue(storage(), (path, body) => api(path, { method: "POST", body }));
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
