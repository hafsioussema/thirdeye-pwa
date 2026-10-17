"use client";

import { Box, CircleHelp, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { MAX_SCAN_BYTES, SCAN_FORMATS } from "@/lib/stores/schemas";
import type { MapStore } from "@/lib/teams/map";

type Format = (typeof SCAN_FORMATS)[number];
const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** A PUT with upload progress (fetch can't report it): the local scan store in development. */
function putFile(url: string, file: File, onProgress: (pct: number) => void): Promise<{ url: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(String(xhr.status))));
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(file);
  });
}

/**
 * The store's 3D scan, in the store plan's panel: add the store to the shared catalog if it is not there yet, upload a
 * scan made with a phone (Vercel Blob in production, the local disk in development), replace or remove it, and a
 * short guide to scan a store. Removing the store from the catalog is offered to whoever added it.
 */
export function ScanPanel({ store, onRemoved }: { store: MapStore; onRemoved: () => void }) {
  const t = useTranslations("App.teams.map.scan");
  const router = useRouter();
  const input = React.useRef<HTMLInputElement>(null);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const scan = store.catalog?.scan ?? null;

  const refresh = () => startTransition(() => router.refresh());

  async function addToCatalog() {
    setBusy(true);
    setError(null);
    const r = await api("/api/stores", { method: "POST", body: { name: store.name, location: { lat: store.lat, lng: store.lng }, ...(store.footprint && { footprint: store.footprint }) } });
    setBusy(false);
    if (r.ok || r.status === 409) refresh();
    else setError(r.network ? t("errors.network") : t("errors.generic"));
  }

  async function upload(file: File) {
    const id = store.catalog?.id;
    if (!id) return;
    const ext = file.name.split(".").pop()?.toLowerCase() as Format | undefined;
    setError(null);
    if (!ext || !SCAN_FORMATS.includes(ext)) return setError(t("errors.format"));
    if (file.size > MAX_SCAN_BYTES) return setError(t("errors.size"));
    const how = await api<{ mode: "blob" | "local" }>(`/api/stores/${id}/scan`);
    if (!how.ok) return setError(how.status === 503 ? t("errors.storage") : how.network ? t("errors.network") : t("errors.generic"));
    const name = `scan-${Date.now()}.${ext}`;
    setProgress(0);
    try {
      let url: string;
      if (how.data.mode === "blob") {
        const { upload: send } = await import("@vercel/blob/client");
        const res = await send(`stores/${id}/${name}`, file, {
          access: "public",
          handleUploadUrl: `/api/stores/${id}/scan/token`,
          contentType: ext === "glb" ? "model/gltf-binary" : "application/octet-stream",
          multipart: file.size > 50 * 1024 * 1024,
          onUploadProgress: (e) => setProgress(Math.round(e.percentage)),
        });
        url = res.url;
      } else {
        url = (await putFile(`/api/stores/${id}/scan/file/${name}`, file, setProgress)).url;
      }
      const r = await api(`/api/stores/${id}/scan`, { method: "PATCH", body: { url, format: ext, size: file.size } });
      if (!r.ok) throw new Error(String(r.status));
      setProgress(null);
      refresh();
    } catch (e) {
      setProgress(null);
      setError((e as Error).message === "network" ? t("errors.network") : t("errors.upload"));
    }
  }

  async function removeScan() {
    const id = store.catalog?.id;
    if (!id) return;
    setBusy(true);
    const r = await api(`/api/stores/${id}/scan`, { method: "DELETE" });
    setBusy(false);
    if (r.ok) refresh();
    else setError(r.status === 404 ? t("errors.notYours") : t("errors.generic"));
  }

  async function removeStore() {
    const id = store.catalog?.id;
    if (!id) return;
    setBusy(true);
    const r = await api(`/api/stores/${id}`, { method: "DELETE" });
    setBusy(false);
    if (r.ok) {
      onRemoved();
      refresh();
    } else setError(t("errors.generic"));
  }

  return (
    <section aria-labelledby="scan-title" className="grid gap-2 rounded-md border border-border p-3">
      <h3 id="scan-title" className="flex items-center gap-2 font-semibold"><Box className="size-4" aria-hidden="true" />{t("title")}</h3>
      {!store.catalog ? (
        <>
          <p className="text-sm text-muted-foreground">{t("notInCatalog")}</p>
          <Button size="sm" variant="outline" className="justify-self-start" disabled={busy} onClick={addToCatalog}>{t("addToCatalog")}</Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {scan ? t("has", { size: sizeText(scan.size), format: scan.format.toUpperCase(), date: new Date(scan.uploadedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) }) : t("none")}
          </p>
          <input
            ref={input}
            type="file"
            accept=".spz,.ply,.splat,.ksplat,.glb"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          {progress !== null ? (
            <div className="grid gap-1">
              <div role="progressbar" aria-label={t("uploading")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-pill bg-muted">
                <div className="h-full bg-primary motion-safe:transition-transform" style={{ transform: `translateX(${progress - 100}%)` }} />
              </div>
              <p aria-live="polite" className="text-sm text-muted-foreground">{t("progress", { pct: progress })}</p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={scan ? "outline" : "default"} disabled={busy} onClick={() => input.current?.click()}>
                <Upload />{t(scan ? "replace" : "upload")}
              </Button>
              {scan && <Button size="sm" variant="ghost" disabled={busy} onClick={removeScan}><Trash2 />{t("remove")}</Button>}
            </div>
          )}
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-primary"><CircleHelp className="size-4" aria-hidden="true" />{t("guide.title")}</summary>
            <ol className="mt-1 grid list-decimal gap-1 ps-5 text-muted-foreground">
              {(["permission", "app", "walk", "export", "align"] as const).map((k) => <li key={k}>{t(`guide.${k}`)}</li>)}
            </ol>
          </details>
          {store.catalog.mine && !store.members.length && (
            confirmRemove ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
                <p className="text-sm">{t("confirmRemoveStore")}</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={removeStore}>{t("removeStoreYes")}</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>{t("cancel")}</Button>
              </div>
            ) : (
              <Button size="sm" variant="ghost" className="justify-self-start text-muted-foreground" onClick={() => setConfirmRemove(true)}><Trash2 />{t("removeStore")}</Button>
            )
          )}
        </>
      )}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </section>
  );
}
