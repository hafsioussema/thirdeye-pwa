"use client";

// Files of a catalog store (3D scans, stand logos): uploaded with Vercel Blob in production, to the local disk in
// development (`GET /api/stores/:id/scan` says which), and read back the same way.
import * as React from "react";
import { sessionFetch } from "@/lib/client/api";

export type FileMode = "blob" | "local";

/** A PUT with upload progress (fetch can't report it): the local store in development. */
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

/** Sends `file` into the store's folder as `name` and returns its URL (then attach it to the scan or the stand). */
export async function uploadStoreFile(id: string, mode: FileMode, name: string, file: File, contentType: string, onProgress: (pct: number) => void): Promise<string> {
  if (mode === "local") return (await putFile(`/api/stores/${id}/scan/file/${name}`, file, onProgress)).url;
  const { upload } = await import("@vercel/blob/client");
  const res = await upload(`stores/${id}/${name}`, file, {
    access: "public",
    handleUploadUrl: `/api/stores/${id}/scan/token`,
    contentType,
    multipart: file.size > 50 * 1024 * 1024,
    onUploadProgress: (e) => onProgress(Math.round(e.percentage)),
  });
  return res.url;
}

/** A store file's bytes: a local file sits behind the session (only the page can refresh it), a Vercel Blob one is public. */
export async function fetchStoreFile(url: string): Promise<Response> {
  const u = new URL(url, location.href);
  const res = u.origin === location.origin ? await sessionFetch(u.pathname) : await fetch(u.href);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  return res;
}

const bitmaps = new Map<string, Promise<ImageBitmap>>();

/** A stand's logo, decoded once per page (for the 3D stands). Null while it loads, or when it can't be read. */
export function useLogo(url: string | null): ImageBitmap | null {
  const [got, setGot] = React.useState<{ url: string; image: ImageBitmap } | null>(null);
  React.useEffect(() => {
    if (!url) return;
    let alive = true;
    let job = bitmaps.get(url);
    if (!job) {
      job = fetchStoreFile(url).then((r) => r.blob()).then((b) => createImageBitmap(b));
      bitmaps.set(url, job);
      job.catch(() => bitmaps.delete(url));
    }
    job.then((image) => alive && setGot({ url, image })).catch((e) => console.warn("Stand logo:", e));
    return () => {
      alive = false;
    };
  }, [url]);
  return url && got?.url === url ? got.image : null;
}

/** A stand's logo for an <img> (an object URL of its bytes, freed when it changes). */
export function useLogoSrc(url: string | null): string | null {
  const [got, setGot] = React.useState<{ url: string; src: string } | null>(null);
  React.useEffect(() => {
    if (!url) return;
    let alive = true;
    let src: string | null = null;
    fetchStoreFile(url)
      .then((r) => r.blob())
      .then((b) => {
        if (!alive) return;
        src = URL.createObjectURL(b);
        setGot({ url, src });
      })
      .catch((e) => console.warn("Stand logo:", e));
    return () => {
      alive = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [url]);
  return url && got?.url === url ? got.src : null;
}
