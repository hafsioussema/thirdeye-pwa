"use client";

import * as React from "react";

/**
 * Keeps the phone's screen on while `active` (a delivery run): the Screen Wake Lock API, asked again whenever the page
 * comes back to the front (the browser drops it when the page is hidden). Browsers without it (older iPhones) get the
 * classic fallback: a tiny muted video looping out of sight, which also keeps the screen awake. `request` can be called
 * from a tap ("Démarrer"), as some browsers want a user gesture. A phone the driver locks by hand still sleeps.
 */
type Sentinel = { released: boolean; release: () => Promise<void>; addEventListener: (type: "release", cb: () => void) => void };
type WakeLockApi = { request: (type: "screen") => Promise<Sentinel> };

export function useWakeLock(active: boolean): { state: "on" | "off"; request: () => void } {
  const [state, setState] = React.useState<"on" | "off">("off");
  const sentinel = React.useRef<Sentinel | null>(null);
  const video = React.useRef<HTMLVideoElement | null>(null);

  const request = React.useCallback(() => {
    const api = (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock;
    if (api) {
      if (sentinel.current && !sentinel.current.released) return;
      api.request("screen").then((s) => {
        sentinel.current = s;
        setState("on");
        s.addEventListener("release", () => setState("off"));
      }).catch(() => setState("off"));
      return;
    }
    if (!video.current) {
      const v = document.createElement("video");
      Object.assign(v, { muted: true, loop: true, playsInline: true, src: "/vendor/stay-awake.mp4" });
      v.setAttribute("playsinline", "");
      v.setAttribute("aria-hidden", "true");
      v.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0";
      document.body.appendChild(v);
      video.current = v;
    }
    video.current.play().then(() => setState("on")).catch(() => setState("off"));
  }, []);

  React.useEffect(() => {
    if (!active) return;
    queueMicrotask(request);
    const back = () => { if (!document.hidden) request(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      void sentinel.current?.release().catch(() => {});
      sentinel.current = null;
      video.current?.pause();
      video.current?.remove();
      video.current = null;
      setState("off");
    };
  }, [active, request]);

  return { state, request };
}
