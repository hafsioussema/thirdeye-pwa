"use client";

import { PackagePlus, Printer, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { ASSET_CATEGORIES, type Asset } from "@/lib/logistics/schemas";

const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

/** "Add equipment": N identical pieces in a depot, then a shortcut to print their QR labels. Native <dialog>. */
export function AddAssetsDialog({ depots }: { depots: { id: string; name: string }[] }) {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [made, setMade] = React.useState<Asset[] | null>(null);

  function open() {
    setMade(null);
    setError(false);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = String(f.get("value") ?? "").replace(",", ".").trim();
    setPending(true);
    setError(false);
    const r = await api<Asset[]>("/api/logistics/assets", {
      method: "POST",
      body: {
        name: String(f.get("name") ?? ""),
        category: String(f.get("category")),
        quantity: Number(f.get("quantity")),
        placeId: String(f.get("placeId")),
        ...(value && { valueCents: Math.round(Number(value) * 100) }),
        ...(String(f.get("note") ?? "").trim() && { note: String(f.get("note")) }),
      },
    });
    setPending(false);
    if (!r.ok) return setError(true);
    setMade(r.data);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={open}><PackagePlus aria-hidden="true" />{t("nav.add")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby="add-assets-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border"
      >
        <div className="grid gap-5 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="add-assets-title" className="text-xl font-semibold">{t("add.title")}</h2>
            <Button variant="ghost" size="icon" aria-label={t("add.cancel")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>

          {depots.length === 0 ? (
            <p className="text-muted-foreground">
              {t("add.noDepot")} <Link href="/app/logistique/lieux" className="font-medium text-primary underline underline-offset-4">{t("nav.places")}</Link>
            </p>
          ) : made ? (
            <div className="grid gap-4">
              <p role="status" className="font-medium">{t("add.done", { count: made.length })}</p>
              <ul className="flex flex-wrap gap-2">
                {made.map((a) => <li key={a.id}><Link href={`/app/logistique/m/${a.code}`} className="rounded-sm font-mono tracking-wider text-primary underline underline-offset-4">{a.code}</Link></li>)}
              </ul>
              <Button asChild><Link href={`/app/logistique/etiquettes?codes=${made.map((a) => a.code).join(",")}`}><Printer aria-hidden="true" />{t("add.printThem")}</Link></Button>
            </div>
          ) : (
            <form onSubmit={submit} className="grid gap-4">
              <Field id="asset-name" name="name" label={t("add.name")} placeholder={t("add.namePlaceholder")} required maxLength={80} />
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-sm font-medium">
                  {t("add.category")}
                  <select name="category" defaultValue="rollup" className={selectClass}>
                    {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
                  </select>
                </label>
                <Field id="asset-qty" name="quantity" label={t("add.quantity")} type="number" inputMode="numeric" min={1} max={50} defaultValue={1} required />
              </div>
              <p className="-mt-2 text-sm text-muted-foreground">{t("add.quantityHint")}</p>
              <label className="grid gap-1.5 text-sm font-medium">
                {t("add.depot")}
                <select name="placeId" className={selectClass}>
                  {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <Field id="asset-value" name="value" label={t("add.value")} hint={t("add.valueHint")} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" />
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
