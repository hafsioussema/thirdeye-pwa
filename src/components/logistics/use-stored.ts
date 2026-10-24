"use client";

import * as React from "react";

// Small per-device preferences (list or map, a dismissed checklist, scanner sound). Conveniences only: when storage is
// unavailable (private mode), the fallback is used and nothing breaks.
const listeners = new Set<() => void>();
const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export function useStored<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const subscribe = React.useCallback((cb: () => void) => {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  }, []);
  const get = React.useCallback(() => {
    const v = read(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  }, [key, fallback, allowed]);
  const value = React.useSyncExternalStore(subscribe, get, () => fallback);
  const set = React.useCallback((v: T) => {
    try { window.localStorage.setItem(key, v); } catch { /* not remembered */ }
    listeners.forEach((l) => l());
  }, [key]);
  return [value, set];
}

const GPS = ["on", "off"] as const;
/** "Joindre ma position": one choice for every form that saves a scan (passport, multi-select, scanner), remembered. */
export function useGpsPreference(): [boolean, (on: boolean) => void] {
  const [v, set] = useStored("logistics.gps", "on", GPS);
  return [v === "on", React.useCallback((on: boolean) => set(on ? "on" : "off"), [set])];
}
