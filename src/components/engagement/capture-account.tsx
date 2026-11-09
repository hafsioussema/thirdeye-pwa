"use client";

import { useEffect, useState } from "react";
import { activateCaptureAccount } from "./capture-storage";

/** Finish account switching before any child can load or write a saved capture. */
export function CaptureAccount({ accountId, children }: { accountId: string; children: React.ReactNode }) {
  const [ready, setReady] = useState("");
  useEffect(() => {
    let live = true;
    activateCaptureAccount(accountId).catch(() => {}).then(() => { if (live) setReady(accountId); });
    return () => { live = false; };
  }, [accountId]);
  return ready === accountId ? children : null;
}
