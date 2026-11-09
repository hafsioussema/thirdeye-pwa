"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { type ImageRef, imageUrl } from "@/lib/engagement/survey-schema";
import { ErrorText, useApiError } from "./ui";

const MAX_SIDE = 1200;
const MAX_BYTES = 380 * 1024; // the server accepts 400 KB

/** Redraws the picture at most MAX_SIDE px wide and re-encodes it as JPEG (white behind transparency) until it fits. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length * 0.75 <= MAX_BYTES) return dataUrl.slice(dataUrl.indexOf(",") + 1);
  }
  throw new Error("too big");
}

/** The optional picture of one question: upload (shrunk in the browser), a mandatory description for screen readers, remove. */
export function QuestionImage({ id, image, disabled, onChange, onBusyChange }: { id: string; image: ImageRef | undefined; disabled: boolean; onChange: (image: ImageRef | undefined) => void; onBusyChange: (busy: boolean) => void }) {
  const t = useTranslations("Engagement.builder.image");
  const apiError = useApiError();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // choosing the same file again must work
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setError(t("badType"));
    setBusy(true); setError(null);
    onBusyChange(true);
    try {
      const data = await shrink(file);
      const r = await api<{ key: string }>("/api/engagement/images", { method: "POST", body: { data } });
      if (!r.ok) return setError(apiError(r));
      onChange({ key: r.data.key, alt: image?.alt ?? "" });
    } catch {
      setError(t("tooBig"));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-md border border-dashed border-input p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t("title")}</span>
        {!disabled && (
          <>
            <input ref={fileInput} id={`${id}-file`} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={t("add")} onChange={pick} disabled={busy} />
            <Button variant="outline" size="sm" disabled={busy} aria-busy={busy} onClick={() => fileInput.current?.click()}><ImagePlus />{busy ? t("uploading") : image ? t("replace") : t("add")}</Button>
            {image && <Button variant="ghost" size="sm" disabled={busy} onClick={() => onChange(undefined)}><Trash2 />{t("remove")}</Button>}
          </>
        )}
      </div>
      {image && (
        <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl(image.key)} alt={image.alt} className="h-24 w-32 rounded-md border border-border bg-muted object-contain" />
          <Field id={`${id}-alt`} label={t("alt")} hint={t("altHint")} value={image.alt} maxLength={160} disabled={disabled || busy} onChange={(e) => onChange({ key: image.key, alt: e.target.value })} error={image.alt.trim() ? undefined : t("altRequired")} />
        </div>
      )}
      {!image && <p className="text-sm text-muted-foreground">{t("hint")}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
