"use client";

import { Pencil, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { ASSET_CATEGORIES, updateAssetBody, type Asset, type AssetCategory } from "@/lib/logistics/schemas";
import { CATEGORY_LOAD, type LoadSpec } from "@/lib/logistics/sizes";
import { MoneyField, NumberStepper, toCents } from "./inputs";
import type { AssetChanges } from "./offline-store";
import { queueAction } from "./use-offline";
import { useChecks } from "./validation";

const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

/**
 * Edit a piece's name, category, value, note and size for loading (where it is and its condition change through their
 * own actions).
 * Offline the edit waits on the phone and the page shows it at once.
 */
export function AssetEditDialog({ asset }: { asset: Asset }) {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const toast = useToast();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [round, setRound] = React.useState(0);
  const v = useChecks();
  const [moneyBad, setMoneyBad] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [ownSize, setOwnSize] = React.useState(Boolean(asset.load));
  const size = asset.load ?? CATEGORY_LOAD[asset.category];

  function open() {
    setOwnSize(Boolean(asset.load));
    v.clear();
    setMoneyBad(false);
    setError(false);
    setRound((n) => n + 1);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const valueCents = toCents(String(f.get("value") ?? ""));
    setMoneyBad(Number.isNaN(valueCents));
    const n = (k: string) => Math.round(Number(f.get(k)));
    const load: LoadSpec | null = ownSize ? { l: n("load-l"), w: n("load-w"), h: n("load-h"), upright: f.get("upright") === "on", top: f.get("top") === "on" } : null;
    // Checked here with the API's schema, online or not: a bad edit is never kept for later only to be refused then.
    const changes = v.check(updateAssetBody, { name: String(f.get("name") ?? "").trim(), category: String(f.get("category")) as AssetCategory, valueCents: Number.isNaN(valueCents) ? null : valueCents, note: String(f.get("note") ?? ""), load }, e.currentTarget) as AssetChanges | null;
    if (!changes || Number.isNaN(valueCents)) return setError(true);
    setPending(true);
    const r = await api(`/api/logistics/assets/${asset.code}`, { method: "PATCH", body: changes });
    setPending(false);
    if (retryLater(r)) {
      queueAction({ kind: "edit", batchId: crypto.randomUUID(), code: asset.code, changes, at: new Date().toISOString() });
      dialog.current?.close();
      return toast({ text: t("toast.queued") });
    }
    if (!r.ok) {
      v.fromServer(r.data);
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
          <Field id="edit-name" name="name" label={t("add.name")} defaultValue={asset.name} aria-required="true" maxLength={80} error={v.error("name", t("errors.name"))} />
          <label className="grid gap-1.5 text-sm font-medium">
            {t("add.category")}
            <select name="category" defaultValue={asset.category} className={selectClass}>
              {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
            </select>
          </label>
          <MoneyField id="edit-value" name="value" label={t("add.value")} hint={t("add.valueHint")}
            defaultValue={asset.valueCents != null ? String(asset.valueCents / 100).replace(".", ",") : ""} error={moneyBad || v.has("valueCents") ? t("inputs.moneyError") : undefined} />
          <Field id="edit-note" name="note" label={t("add.note")} defaultValue={asset.note} maxLength={280} />
          <fieldset className="grid min-w-0 gap-3 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-medium">{t("load.size.title")}</legend>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={!ownSize} onChange={(e) => setOwnSize(!e.target.checked)} className="size-5 accent-[var(--color-primary)]" />
              {t("load.size.category", { l: CATEGORY_LOAD[asset.category].l, w: CATEGORY_LOAD[asset.category].w, h: CATEGORY_LOAD[asset.category].h })}
            </label>
            {ownSize && (
              <>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
                  <NumberStepper id="load-l" name="load-l" label={t("load.size.l")} defaultValue={size.l} min={1} max={1400} />
                  <NumberStepper id="load-w" name="load-w" label={t("load.size.w")} defaultValue={size.w} min={1} max={1400} />
                  <NumberStepper id="load-h" name="load-h" label={t("load.size.h")} defaultValue={size.h} min={1} max={1400} />
                </div>
                <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="upright" defaultChecked={size.upright} className="size-5 accent-[var(--color-primary)]" />{t("load.size.upright")}</label>
                <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="top" defaultChecked={size.top} className="size-5 accent-[var(--color-primary)]" />{t("load.size.top")}</label>
              </>
            )}
          </fieldset>
          {error && <p role="alert" className="text-sm font-medium text-danger">{moneyBad || v.has("name") || v.has("load") || v.has("note") ? t("errors.fix") : t("edit.error")}</p>}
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
