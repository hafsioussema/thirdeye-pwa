"use client";

import { Camera, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { useMissionQueue } from "./use-mission-queue";

/** The photo made small on the phone before it is sent: at most 1280 px, JPEG, about 150 KB. */
export async function resizeToJpeg(file: File, max = 1280, quality = 0.72): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * "Photo de mon stand": the promoter shows their project manager the stand is set up. The back camera opens on a
 * phone; the photo is resized here, sent, and shown as a thumbnail (removable the same day). Three a day.
 */
export function StandPhotos({ assignmentId, photos }: { assignmentId: string; photos: { id: string; at: string }[] }) {
  const t = useTranslations("App.missions.photos");
  const router = useRouter();
  const input = React.useRef<HTMLInputElement>(null);
  const [state, setState] = React.useState<"idle" | "sending" | "failed" | "full" | "storage">("idle");
  const [, startTransition] = React.useTransition();
  const { queue, add } = useMissionQueue();
  // Taken without a network: shown from the phone until they are sent.
  const waiting = queue.flatMap((a) => (a.kind === "photo" && a.assignmentId === assignmentId ? [a] : []));
  const full = photos.length + waiting.length >= 3;

  async function picked(file: File | undefined) {
    if (!file) return;
    setState("sending");
    const image = await resizeToJpeg(file).catch(() => null);
    if (!image) return setState("failed");
    // No network on the stand: kept on the phone, sent by itself once the network is back.
    const keep = () => {
      // A photo is the biggest thing kept: a full phone may refuse it, say so instead of losing it quietly.
      setState(add({ kind: "photo", assignmentId, image }) ? "idle" : "storage");
    };
    if (!navigator.onLine) return keep();
    const r = await api("/api/teams/photos", { method: "POST", body: { assignmentId, image } });
    if (r.network) return keep();
    if (!r.ok) return setState((r.data as { code?: string } | null)?.code === "TOO_MANY_PHOTOS" ? "full" : "failed");
    setState("idle");
    startTransition(() => router.refresh());
  }

  async function remove(id: string) {
    const r = await api(`/api/teams/photos/${id}`, { method: "DELETE" });
    if (r.ok) startTransition(() => router.refresh());
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {photos.map((p) => (
          <div key={p.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo served by the API, not a static asset */}
            <img src={`/api/teams/photos/${p.id}`} alt={t("thumb")} className="size-20 rounded-md border border-border object-cover" />
            <button type="button" onClick={() => void remove(p.id)} aria-label={t("remove")} className="absolute -end-2 -top-2 grid size-7 place-items-center rounded-pill border border-border bg-card shadow">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ))}
        {waiting.map((w) => (
          <div key={w.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- the photo kept on the phone, not sent yet */}
            <img src={w.image} alt={t("waiting")} className="size-20 rounded-md border border-dashed border-info object-cover opacity-80" />
            <span className="absolute inset-x-1 bottom-1 rounded-sm bg-info-soft px-1 text-center text-[10px] font-semibold text-info">{t("waitingShort")}</span>
          </div>
        ))}
        {!full && (
          <button type="button" onClick={() => input.current?.click()} disabled={state === "sending"}
            className={cn("grid size-20 place-items-center rounded-md border border-dashed border-input bg-muted text-xs font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring", state === "sending" && "animate-pulse")}>
            <span className="grid justify-items-center gap-1"><Camera className="size-6 text-primary" aria-hidden="true" />{state === "sending" ? t("sending") : t("add")}</span>
          </button>
        )}
        <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { void picked(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <p aria-live="polite" className={cn("text-xs", state === "failed" || state === "full" || state === "storage" ? "font-medium text-danger" : "text-muted-foreground")}>
        {state === "failed" ? t("failed") : state === "storage" ? t("storageFull") : state === "full" || full ? t("full") : t("hint")}
      </p>
    </div>
  );
}
