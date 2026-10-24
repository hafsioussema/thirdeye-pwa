"use client";

import { Pencil, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { fieldErrors } from "@/lib/client/field-errors";
import { ASSET_CATEGORIES, type Asset, type AssetCategory } from "@/lib/logistics/schemas";
import { queueAction } from "./use-offline";

const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

/**
 * Edit a piece's name, category, value and note (where it is and its condition change through their own actions).
 * Offline the edit waits on the phone and the page shows it at once.
 */
export function AssetEditDialog({ asset }: { asset: Asset }) {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const toast = useToast();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [round, setRound] = React.useState(0);
  const [invalid, setInvalid] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  function open() {
    setInvalid(new Set());
    setError(false);
    setRound((n) => n + 1);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = String(f.get("value") ?? "").replace(",", ".").trim();
    const changes = { name: String(f.get("name") ?? "").trim(), category: String(f.get("category")) as AssetCategory, valueCents: value ? Math.round(Number(value) * 100) : null, note: String(f.get("note") ?? "") };
    setPending(true);
    const r = await api(`/api/logistics/assets/${asset.code}`, { method: "PATCH", body: changes });
    setPending(false);
    if (retryLater(r)) {
      // Checked here as the server would, so a bad edit is not kept for later only to be refused then.
      const bad = new Set([...(changes.name ? [] : ["name"]), ...(changes.valueCents === null || Number.isFinite(changes.valueCents) ? [] : ["valueCents"])]);
      if (bad.size) { setInvalid(bad); return setError(true); }
      queueAction({ kind: "edit", batchId: crypto.randomUUID(), code: asset.code, changes, at: new Date().toISOString() });
      dialog.current?.close();
      return toast({ text: t("toast.queued") });
    }
    if (!r.ok) {
      setInvalid(fieldErrors(r.data));
      return setError(true);
    }
    dialog.current?.close();
    toast({ text: t("edit.saved") });
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={open}><Pencil aria-hidden="true" />{t("edit.open")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby="edit-asset-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border"
      >
        <form key={round} onSubmit={submit} noValidate className="grid gap-4 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="edit-asset-title" className="text-xl font-semibold">{t("edit.title", { code: asset.code })}</h2>
            <Button type="button" variant="ghost" size="icon" aria-label={t("add.cancel")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          <Field id="edit-name" name="name" label={t("add.name")} defaultValue={asset.name} required maxLength={80} error={invalid.has("name") ? t("errors.name") : undefined} />
          <label className="grid gap-1.5 text-sm font-medium">
            {t("add.category")}
            <select name="category" defaultValue={asset.category} className={selectClass}>
              {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
            </select>
          </label>
          <Field id="edit-value" name="value" label={t("add.value")} hint={t("add.valueHint")} inputMode="decimal"
            defaultValue={asset.valueCents != null ? String(asset.valueCents / 100) : ""} error={invalid.has("valueCents") ? t("errors.value") : undefined} />
          <Field id="edit-note" name="note" label={t("add.note")} defaultValue={asset.note} maxLength={280} />
          {error && <p role="alert" className="text-sm font-medium text-danger">{invalid.size ? t("errors.fix") : t("edit.error")}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("add.cancel")}</Button>
            <Button type="submit" disabled={pending}>{t("edit.save")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Retire a piece from the fleet, for good: the first tap asks (with an optional reason), the second retires it. */
export function RetireAssetButton({ code }: { code: string }) {
  const tl = useTranslations("App.logistics");
  const t = useTranslations("App.logistics.retire");
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [pending, setPending] = React.useState(false);

  async function retire() {
    setPending(true);
    const r = await api(`/api/logistics/assets/${code}/retire`, { method: "POST", body: note.trim() ? { note } : {} });
    setPending(false);
    if (retryLater(r)) {
      queueAction({ kind: "retire", batchId: crypto.randomUUID(), code, ...(note.trim() && { note }), at: new Date().toISOString() });
      setConfirming(false);
      return toast({ text: tl("toast.queued") });
    }
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    toast({ text: t("done", { code }) });
    setConfirming(false);
    router.refresh();
  }

  if (!confirming) return <Button variant="ghost" onClick={() => setConfirming(true)} className="justify-self-start text-danger"><Trash2 aria-hidden="true" />{t("open")}</Button>;
  return (
    <div className="grid gap-3 rounded-lg border border-danger/40 bg-danger-soft p-4">
      <p className="text-sm font-medium">{t("warning")}</p>
      <label className="grid gap-1.5 text-sm font-medium">
        {t("reason")}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} placeholder={t("reasonPlaceholder")} className="h-11 rounded-md border border-input bg-card px-3 text-base" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="destructive" onClick={retire} disabled={pending} className="border border-danger/40"><Trash2 aria-hidden="true" />{t("confirm")}</Button>
        <Button variant="ghost" onClick={() => setConfirming(false)}>{t("cancel")}</Button>
      </div>
    </div>
  );
}
