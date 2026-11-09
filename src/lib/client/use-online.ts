"use client";

import { useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

/** Browser connectivity is a hint, not confirmation that a queued write reached the server. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
