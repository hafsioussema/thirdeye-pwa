"use client";

import { CloudOff, Wifi } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { useOnline } from "./use-offline";

/**
 * The frame of the pages opened from a link without an account (driver, reception): the brand mark, the connection pill
 * and the content. No app menu: the person has no account.
 */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 flex items-center border-b border-border bg-background px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Logo />
      </header>
      <ConnectionPill />
      <main id="main" className="mx-auto grid w-full max-w-2xl gap-5 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">{children}</main>
    </div>
  );
}

/** "Vous êtes hors ligne" while the connection is down, "De retour en ligne" in green for a moment when it is back. */
function ConnectionPill() {
  const t = useTranslations("App.logistics.offline");
  const online = useOnline();
  const [back, setBack] = React.useState(false);
  React.useEffect(() => {
    const up = () => setBack(true);
    window.addEventListener("online", up);
    return () => window.removeEventListener("online", up);
  }, []);
  React.useEffect(() => {
    if (!back) return;
    const timer = window.setTimeout(() => setBack(false), 3000);
    return () => window.clearTimeout(timer);
  }, [back]);
  const tone = !online ? "off" : back ? "back" : null;
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4rem)] z-30 flex justify-center px-4">
      {tone && (
        <span className={cn(
          "flex items-center gap-2 rounded-pill border px-4 py-2 text-sm font-medium shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2",
          tone === "back" ? "border-success/30 bg-success-soft text-success" : "border-warning/30 bg-warning-soft text-warning",
        )}>
          {tone === "back" ? <Wifi className="size-4" aria-hidden="true" /> : <CloudOff className="size-4" aria-hidden="true" />}
          {tone === "back" ? t("backAgain") : t("banner")}
        </span>
      )}
    </div>
  );
}

/**
 * The link's token: from the URL, or from `?t=` when the service worker shows the page kept for offline use
 * (`/livraison/offline?t=…`, `/reception/offline?t=…`).
 */
export function useLinkToken() {
  const params = useParams<{ token?: string }>();
  const search = useSearchParams();
  const token = params.token ?? search.get("t"); // the offline copies are static routes, told the token with ?t=
  return token && /^[a-f\d]{24}\.[\w-]{32}$/i.test(token) ? token : null;
}

/** A photo from the phone, shrunk in the browser (1280 px, JPEG) so it stays under the server's 600 KB. */
export async function shrinkPhoto(file: File): Promise<{ dataUrl: string; contentType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.75, 0.6, 0.45]) {
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length * 0.75 < 580 * 1024) return { dataUrl, contentType: "image/jpeg" };
  }
  throw new Error("photo too large");
}
