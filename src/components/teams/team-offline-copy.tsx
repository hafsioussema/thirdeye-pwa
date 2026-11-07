"use client";

import * as React from "react";
import { TEAM_COPY_KEY, type TeamCopy } from "@/lib/teams/offline-copy";

/** Mounted on the PM pages seen online: keeps the phone's offline copy as fresh as the page. Renders nothing. */
export function TeamOfflineCopy({ copy }: { copy: TeamCopy }) {
  React.useEffect(() => {
    try {
      localStorage.setItem(TEAM_COPY_KEY, JSON.stringify(copy));
      // Tells the service worker this phone holds a PM copy: only then does it send their pages to it offline.
      navigator.serviceWorker?.controller?.postMessage({ type: "team-copy" });
    } catch {
      // Full or blocked storage: no offline copy, the page itself still works.
    }
  }, [copy]);
  return null;
}

/** Logout on a shared phone: the team's copy goes with the session. */
export function clearTeamOfflineCopy() {
  try {
    localStorage.removeItem(TEAM_COPY_KEY);
  } catch {
    // nothing kept
  }
}
