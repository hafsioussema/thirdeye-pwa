"use client";

import { CopyPlus, PackagePlus, Printer, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { fieldErrors } from "@/lib/client/field-errors";
import { ASSET_CATEGORIES, type Asset, type AssetCategory } from "@/lib/logistics/schemas";
import { MoneyField, NumberStepper, toCents } from "./inputs";
import { LLink } from "./nav";
import { useOnlineOnly } from "./use-offline";

const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

export type AssetPreset = { name: string; category: AssetCategory; valueCents: number | null; placeId?: string };

/**
 * "Add equipment": N identical pieces in a depot, then a shortcut to print their QR labels. Native <dialog>.
 * With `preset` (from a passport) it opens filled in as "Add identical pieces".
 */
export function AddAssetsDialog({ depots, preset }: { depots: { id: string; name: string }[]; preset?: AssetPreset }) {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [invalid, setInvalid] = React.useState<Set<string>>(new Set());
  const [made, setMade] = React.useState<Asset[] | null>(null);
  const [round, setRound] = React.useState(0); // remounts the form with fresh defaults each time it opens

  const ifOnline = useOnlineOnly();
  function open() {
    setMade(null);
    setError(false);
    setInvalid(new Set());
    setRound((n) => n + 1);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const cents = toCents(String(f.get("value") ?? ""));
    if (Number.isNaN(cents)) { setInvalid(new Set(["valueCents"])); return setError(true); }
    setPending(true);
    setError(false);
    const r = await api<Asset[]>("/api/logistics/assets", {
      method: "POST",
      body: {
        name: String(f.get("name") ?? ""),
        category: String(f.get("category")),
        quantity: Number(f.get("quantity")),
        placeId: String(f.get("placeId")),
        ...(cents !== null && { valueCents: cents }),
        ...(String(f.get("note") ?? "").trim() && { note: String(f.get("note")) }),
      },
    });
    setPending(false);
    if (!r.ok) {
      setInvalid(fieldErrors(r.data));
      return setError(true);
    }
    setMade(r.data);
    router.refresh();
  }

  return (
    <>
      {preset ? (
        <Button variant="outline" onClick={() => ifOnline(open)}><CopyPlus aria-hidden="true" />{t("add.same")}</Button>
      ) : (
        <Button variant="outline" onClick={() => ifOnline(open)}><PackagePlus aria-hidden="true" />{t("nav.add")}</Button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="add-assets-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border"
      >
        <div className="grid gap-5 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="add-assets-title" className="text-xl font-semibold">{preset ? t("add.same") : t("add.title")}</h2>
            <Button variant="ghost" size="icon" aria-label={t("add.cancel")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>

          {depots.length === 0 ? (
            <p className="text-muted-foreground">
              {t("add.noDepot")} <LLink href="/app/logistique/lieux" className="font-medium text-primary underline underline-offset-4">{t("nav.places")}</LLink>
            </p>
          ) : made ? (
            <div className="grid gap-4">
              <p role="status" className="font-medium">{t("add.done", { count: made.length })}</p>
              <ul className="flex flex-wrap gap-2">
                {made.map((a) => <li key={a.id}><LLink href={`/app/logistique/m/${a.code}`} className="rounded-sm font-mono tracking-wider text-primary underline underline-offset-4">{a.code}</LLink></li>)}
              </ul>
              <Button asChild><LLink href={`/app/logistique/etiquettes?codes=${made.map((a) => a.code).join(",")}`}><Printer aria-hidden="true" />{t("add.printThem")}</LLink></Button>
            </div>
          ) : (
            <form key={round} onSubmit={submit} className="grid gap-4" noValidate>
              <Field id="asset-name" name="name" label={t("add.name")} placeholder={t("add.namePlaceholder")} required maxLength={80} defaultValue={preset?.name}
                error={invalid.has("name") ? t("errors.name") : undefined} />
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-sm font-medium">
                  {t("add.category")}
                  <select name="category" defaultValue={preset?.category ?? "rollup"} className={selectClass}>
                    {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
                  </select>
                </label>
                <NumberStepper id="asset-qty" name="quantity" label={t("add.quantity")} min={1} max={50} defaultValue={1} error={invalid.has("quantity") ? t("errors.quantity") : undefined} />
              </div>
              <p className="-mt-2 text-sm text-muted-foreground">{t("add.quantityHint")}</p>
              <label className="grid gap-1.5 text-sm font-medium">
                {t("add.depot")}
                <select name="placeId" defaultValue={preset?.placeId && depots.some((d) => d.id === preset.placeId) ? preset.placeId : depots[0]?.id} className={selectClass}>
                  {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <MoneyField id="asset-value" name="value" label={t("add.value")} hint={t("add.valueHint")}
                defaultValue={preset?.valueCents != null ? String(preset.valueCents / 100).replace(".", ",") : undefined} error={invalid.has("valueCents") ? t("inputs.moneyError") : undefined} />
              <Field id="asset-note" name="note" label={t("add.note")} maxLength={280} />
              {error && <p role="alert" className="text-sm font-medium text-danger">{t("add.error")}</p>}
              <Button type="submit" disabled={pending}><PackagePlus aria-hidden="true" />{t("add.submit")}</Button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
