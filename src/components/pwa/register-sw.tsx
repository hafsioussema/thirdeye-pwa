"use client";

import { useEffect } from "react";

/**
 * Registers the service worker in production builds only (a worker in dev serves stale code and confuses HMR).
 * In dev, a worker left over from a production run on the same origin (e.g. `docker compose up` on :3000) is removed
 * with its caches, then the page reloads once so it runs the fresh code instead of cached chunks.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void (async () => {
        const registrations = await navigator.serviceWorker.getRegistrations();
        if (!registrations.length) return;
        await Promise.all(registrations.map((r) => r.unregister()));
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith("thirdeye-")).map((k) => caches.delete(k)));
        window.location.reload();
      })();
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
      console.error("Service worker registration failed", err);
    });
  }, []);
  return null;
}
