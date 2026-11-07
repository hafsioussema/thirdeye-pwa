"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

/** Reloads the server data every `seconds` while the page is visible, so check-ins and alerts arrive without a tap. */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  React.useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [router, seconds]);
  return null;
}
