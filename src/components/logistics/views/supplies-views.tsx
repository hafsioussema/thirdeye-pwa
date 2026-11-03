"use client";

import { ArrowLeft, Ban, Barcode as BarcodeIcon, ClipboardCheck, ClipboardList, PackagePlus, Pencil, Plus, Printer, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import type { Order } from "@/lib/logistics/delivery-schemas";
import { forecastAll, type Forecast } from "@/lib/logistics/supply-forecast";
import { createSupplyBody, stockBody, SUPPLY_KINDS, SUPPLY_SORTS, updateSupplyBody, type Supply, type SupplyKind, type SupplyMove, type SupplySort } from "@/lib/logistics/supply-schemas";
import { cn } from "@/lib/utils";
import { ListTools, MoneyField, NumberStepper, plain, toCents } from "../inputs";
import { keepInUrl, LLink } from "../nav";
import type { PlaceOption } from "../passport-actions";
import { useOnlineOnly } from "../use-offline";
import { FieldError, useChecks } from "../validation";
import { Barcode } from "./supply-labels";

const num = new Intl.NumberFormat("fr-FR");
const dayFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Tunis" });
const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

export type SuppliesFilters = { q?: string; kind?: SupplyKind; sort?: SupplySort };

const total = (s: Supply) => s.stock.reduce((n, x) => n + x.quantity, 0);

/** "Rupture prévue dans 3 jours", "Sous le minimum", or nothing to say: one line, words not colour. */
export function ForecastText({ f, minStock }: { f: Forecast; minStock: number | null }) {
  const t = useTranslations("App.logistics.supplies.forecast");
  const parts = [
    f.daysLeft !== null && f.atRisk ? (f.daysLeft === 0 ? t("outToday") : t("outIn", { days: f.daysLeft })) : null,
    minStock !== null && f.stock <= minStock ? t("underMin", { min: minStock }) : null,
    f.perDay !== null ? t("perDay", { n: num.format(f.perDay) }) : t("noRate"),
    f.suggest > 0 ? t("suggest", { n: num.format(f.suggest) }) : null,
  ].filter(Boolean);
  return (
    <span className={cn("inline-flex items-start gap-1.5 text-sm", f.atRisk ? "font-medium text-warning" : "text-muted-foreground")}>
      {f.atRisk && <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      {parts.join(" · ")}
    </span>
  );
}

/**
 * Lot 5: the brand's consumables, the stock in each place and, on sites, how long it lasts (from the counts). Products
 * running out come first, above the list. Filters run in the page (no reload), kept in the URL.
 */
export function SuppliesView({ supplies, moves, orders, places, filters, today }: {
  supplies: Supply[]; moves: SupplyMove[]; orders: Order[]; places: PlaceOption[]; filters: SuppliesFilters; today: string;
}) {
  const t = useTranslations("App.logistics");
  const [query, setQuery] = React.useState(filters.q ?? "");
  const [kind, setKind] = React.useState<SupplyKind | "">(filters.kind ?? "");
  const [sort, setSort] = React.useState<SupplySort>(filters.sort ?? "name");
  const forecasts = React.useMemo(() => forecastAll(supplies, moves, orders, today), [supplies, moves, orders, today]);
  const risky = forecasts.filter((f) => f.atRisk);

  React.useEffect(() => {
    const sp = new URLSearchParams();
    if (query.trim()) sp.set("q", query.trim());
    if (kind) sp.set("kind", kind);
    if (sort !== "name") sp.set("sort", sort);
    keepInUrl(`/app/logistique/consommables${sp.size ? `?${sp}` : ""}`);
  }, [kind, query, sort]);

  const q = plain(query.trim());
  const riskOf = (s: Supply) => forecasts.filter((f) => f.supply.id === s.id && f.atRisk).length;
  const shown = supplies
    .filter((s) => (!kind || s.kind === kind) && (!q || plain(`${s.name} ${s.ean ?? ""}`).includes(q)))
    .sort((a, b) => Number(Boolean(a.retiredAt)) - Number(Boolean(b.retiredAt))
      || (sort === "stock" ? total(b) - total(a) : sort === "risk" ? riskOf(b) - riskOf(a) : 0)
      || a.name.localeCompare(b.name, "fr"));

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("title")}</LLink></Button>
      <PageHeader className="mb-0" title={t("supplies.title")} lead={t("supplies.lead")} action={
        <div className="flex flex-wrap gap-2">
          <SupplyDialog />
          {supplies.some((s) => !s.retiredAt && s.ean) && <Button variant="outline" asChild><LLink href="/app/logistique/consommables/etiquettes"><Printer aria-hidden="true" />{t("supplies.labels")}</LLink></Button>}
        </div>
      } />

      {risky.length > 0 && (
        <section aria-labelledby="supplies-risk" className="grid gap-3 rounded-lg border border-warning/50 bg-warning-soft p-4">
          <h2 id="supplies-risk" className="flex items-center gap-2 font-semibold text-warning"><TriangleAlert className="size-5" aria-hidden="true" />{t("supplies.risk", { count: risky.length })}</h2>
          <ul className="grid gap-2">
            {risky.map((f) => (
              <li key={`${f.supply.id}-${f.place.id}`} className="grid gap-0.5 rounded-md bg-card p-3">
                <span><strong>{f.supply.name}</strong> · <LLink href={`/app/logistique/lieux/${f.place.id}`} className="underline underline-offset-4">{f.place.name}</LLink> · {t("supplies.left", { n: num.format(f.stock) })}</span>
                <ForecastText f={f} minStock={f.supply.minStock} />
                {f.suggest > 0 && (
                  <Button variant="outline" size="sm" asChild className="mt-1 justify-self-start">
                    <LLink href={`/app/logistique/commandes?site=${f.place.id}&supply=${f.supply.id}:${f.suggest}`}><ClipboardList aria-hidden="true" />{t("supplies.order")}</LLink>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {supplies.length === 0 ? (
        <div className="grid gap-2 rounded-lg border border-dashed border-input bg-card p-6">
          <h2 className="text-xl font-semibold">{t("supplies.empty")}</h2>
          <p className="max-w-[56ch] text-muted-foreground">{t("supplies.emptyText")}</p>
        </div>
      ) : (
        <>
          <ListTools id="supplies" query={query} onQuery={setQuery} searchLabel={t("supplies.search")} sort={sort} onSort={setSort} sortLabel={t("supplies.sortLabel")}
            sorts={SUPPLY_SORTS.map((v) => ({ value: v, label: t(`supplies.sorts.${v}`) }))}>
            <label className="grid gap-1.5 text-sm font-medium">
              {t("supplies.kindLabel")}
              <select value={kind} onChange={(e) => setKind(e.target.value as SupplyKind | "")} className={inputClass}>
                <option value="">{t("supplies.all")}</option>
                {SUPPLY_KINDS.map((k) => <option key={k} value={k}>{t(`supplies.kind.${k}`)}</option>)}
              </select>
            </label>
          </ListTools>
          {shown.length === 0 ? <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("supplies.noMatch")}</p> : (
            <ul className="grid gap-3">{shown.map((s) => <li key={s.id}><SupplyCard supply={s} forecasts={forecasts.filter((f) => f.supply.id === s.id)} places={places} /></li>)}</ul>
          )}
        </>
      )}
    </div>
  );
}

/** The stock of one place's consumables, with the forecast (a site's page). */
export function PlaceSupplies({ placeId, supplies, moves, orders, today }: { placeId: string; supplies: Supply[]; moves: SupplyMove[]; orders: Order[]; today: string }) {
  const t = useTranslations("App.logistics");
  const here = supplies.filter((s) => !s.retiredAt && s.stock.some((x) => x.place.id === placeId));
  const forecasts = forecastAll(here, moves, orders, today).filter((f) => f.place.id === placeId);
  if (!here.length) return <p className="text-muted-foreground">{t("place.noSupplies")}</p>;
  return (
    <ul className="grid gap-2">
      {here.map((s) => {
        const f = forecasts.find((x) => x.supply.id === s.id);
        return (
          <li key={s.id} className="grid gap-0.5 rounded-md border border-border bg-card p-3">
            <span className="flex flex-wrap justify-between gap-2"><span className="font-medium">{s.name}</span><span className="tabular-nums font-semibold">{num.format(s.stock.find((x) => x.place.id === placeId)!.quantity)}</span></span>
            {f && <ForecastText f={f} minStock={s.minStock} />}
            {f?.lastCountAt && <span className="text-sm text-muted-foreground">{t("supplies.lastCount", { date: dayFmt.format(new Date(f.lastCountAt)) })}</span>}
          </li>
        );
      })}
    </ul>
  );
}

type Panel = "in" | "count" | "edit" | null;

function SupplyCard({ supply: s, forecasts, places }: { supply: Supply; forecasts: (Forecast & { place: { id: string } })[]; places: PlaceOption[] }) {
  const t = useTranslations("App.logistics.supplies");
  const router = useRouter();
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const [panel, setPanel] = React.useState<Panel>(null);
  const [placeId, setPlaceId] = React.useState("");
  const [quantity, setQuantity] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const v = useChecks();
  const depots = places.filter((p) => p.kind === "depot");
  const toggle = (p: Panel) => {
    setPanel(panel === p ? null : p);
    // Where this product already is first: the depot it is stocked in, the place it was counted in.
    const held = s.stock.filter((x) => x.quantity > 0 && (p !== "in" || x.place.kind === "depot")).sort((a, b) => b.quantity - a.quantity)[0]?.place.id;
    setPlaceId(held ?? (p === "in" ? depots : places)[0]?.id ?? "");
    setQuantity(p === "in" ? 100 : 0);
    v.clear();
  };

  async function move(type: "in" | "count", form: HTMLFormElement) {
    // A stock-in is at least 1 (the server says so too); the schema checks the place and the number.
    const body = v.check(stockBody.refine((b) => b.type !== "in" || b.quantity >= 1, { path: ["quantity"], message: "at least 1" }), { batchId: crypto.randomUUID(), type, placeId, quantity }, form);
    if (!body) return;
    setBusy(true);
    const r = await api(`/api/logistics/supplies/${s.id}/stock`, { method: "POST", body });
    setBusy(false);
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    toast({ text: t(type === "in" ? "stockedIn" : "countSaved") });
    setPanel(null);
    router.refresh();
  }

  async function retire(retired: boolean) {
    setBusy(true);
    const r = await api(`/api/logistics/supplies/${s.id}`, { method: "PATCH", body: { retired } });
    setBusy(false);
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    router.refresh();
  }

  return (
    <Card className={cn("grid gap-3 p-4", s.retiredAt && "opacity-80")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-semibold">{s.name}</h3>
          <span className="text-sm text-muted-foreground">{t(`kind.${s.kind}`)}{s.ean && <> · <span className="font-mono tracking-wider">{s.ean}</span></>}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {s.retiredAt && <Badge icon={<Ban />}>{t("retired")}</Badge>}
          <span className="tabular-nums font-semibold">{t("total", { n: num.format(total(s)) })}</span>
        </div>
      </div>

      {s.stock.length === 0 ? <p className="text-sm text-muted-foreground">{t("noStock")}</p> : (
        <ul className="grid gap-1.5">
          {s.stock.map((x) => {
            const f = forecasts.find((y) => y.place.id === x.place.id);
            return (
              <li key={x.place.id} className="grid gap-0.5 border-t border-border pt-1.5 first:border-t-0 first:pt-0">
                <span className="flex flex-wrap justify-between gap-2">
                  <LLink href={`/app/logistique/lieux/${x.place.id}`} className="underline-offset-4 hover:underline">{x.place.name}<span className="text-muted-foreground"> · {t(`place.${x.place.kind}`)}</span></LLink>
                  <span className="tabular-nums">{num.format(x.quantity)}</span>
                </span>
                {f && <ForecastText f={f} minStock={s.minStock} />}
              </li>
            );
          })}
        </ul>
      )}

      {s.retiredAt ? (
        <Button variant="outline" className="justify-self-start" disabled={busy} onClick={() => ifOnline(() => void retire(false))}><RotateCcw aria-hidden="true" />{t("restore")}</Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant={panel === "in" ? "default" : "outline"} aria-expanded={panel === "in"} disabled={!depots.length} onClick={() => toggle("in")}><Plus aria-hidden="true" />{t("stockIn")}</Button>
          <Button variant={panel === "count" ? "default" : "outline"} aria-expanded={panel === "count"} disabled={!places.length} onClick={() => toggle("count")}><ClipboardCheck aria-hidden="true" />{t("count")}</Button>
          <Button variant={panel === "edit" ? "default" : "ghost"} aria-expanded={panel === "edit"} onClick={() => toggle("edit")}><Pencil aria-hidden="true" />{t("edit")}</Button>
          {s.ean && <Button variant="ghost" asChild><LLink href={`/app/logistique/consommables/etiquettes?ids=${s.id}`}><BarcodeIcon aria-hidden="true" />{t("label")}</LLink></Button>}
          <Button variant="ghost" disabled={busy} onClick={() => ifOnline(() => void retire(true))}><Ban aria-hidden="true" />{t("retire")}</Button>
        </div>
      )}

      {(panel === "in" || panel === "count") && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; ifOnline(() => void move(panel, form)); }} className="grid gap-3 rounded-md bg-muted p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="grid gap-1.5 text-sm font-medium">{t(panel === "in" ? "depot" : "place.label")}
            <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} aria-required="true" aria-invalid={v.has("placeId") || undefined} aria-describedby={`stock-place-${s.id}-error`} className={inputClass}>
              {!placeId && <option value="">{t("choose")}</option>}
              {(panel === "in" ? depots : places).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <FieldError id={`stock-place-${s.id}-error`} message={v.error("placeId")} />
          </label>
          <NumberStepper id={`supply-qty-${s.id}`} label={t(panel === "in" ? "quantity" : "counted")} value={quantity} onChange={setQuantity} min={panel === "in" ? 1 : 0} max={1_000_000} error={v.error("quantity")} />
          <Button type="submit" disabled={busy}>{t(panel === "in" ? "stockInSubmit" : "countSubmit")}</Button>
          {panel === "count" && <p className="text-sm text-muted-foreground sm:col-span-3">{t("countHint")}</p>}
        </form>
      )}
      {panel === "edit" && <SupplyForm supply={s} onDone={() => setPanel(null)} />}
    </Card>
  );
}

/** "Add a product", in a native <dialog>. */
function SupplyDialog() {
  const t = useTranslations("App.logistics.supplies");
  const dialog = React.useRef<HTMLDialogElement>(null);
  const ifOnline = useOnlineOnly();
  const [round, setRound] = React.useState(0);
  const [made, setMade] = React.useState<Supply | null>(null);
  return (
    <>
      <Button variant="outline" onClick={() => ifOnline(() => { setMade(null); setRound((n) => n + 1); dialog.current?.showModal(); })}><PackagePlus aria-hidden="true" />{t("add")}</Button>
      <dialog ref={dialog} aria-labelledby="supply-add-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border">
        <div className="grid gap-5 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="supply-add-title" className="text-xl font-semibold">{t("addTitle")}</h2>
            <Button variant="ghost" size="icon" aria-label={t("close")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          {made ? (
            <div className="grid gap-4">
              <p role="status" className="font-medium">{t("addedWithCode", { name: made.name })}</p>
              {made.ean && (
                <div className="grid justify-items-center gap-1 rounded-md border border-border bg-white p-4 text-black">
                  <Barcode ean={made.ean} className="h-20 w-full max-w-60" />
                  <p className="font-mono tracking-[0.2em]">{made.ean}</p>
                </div>
              )}
              <Button asChild><LLink href={`/app/logistique/consommables/etiquettes?ids=${made.id}`}><Printer aria-hidden="true" />{t("printLabel")}</LLink></Button>
            </div>
          ) : <SupplyForm key={round} onDone={setMade} />}
        </div>
      </dialog>
    </>
  );
}

/** A product's name, type, barcode, unit cost and minimum: new, or edited in place. */
function SupplyForm({ supply, onDone }: { supply?: Supply; onDone: (s: Supply) => void }) {
  const t = useTranslations("App.logistics.supplies");
  const router = useRouter();
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const v = useChecks();
  const [taken, setTaken] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const id = supply?.id ?? "new";

  async function submit(form: HTMLFormElement) {
    const f = new FormData(form);
    const rawEan = supply ? String(f.get("ean") ?? "").trim() : "";
    const cents = toCents(String(f.get("cost") ?? ""));
    const min = String(f.get("minStock") ?? "").trim();
    const asNumber = (s: string) => (/^\d+$/.test(s) ? Number(s) : Number.NaN);
    setTaken(false);
    const raw = {
      name: String(f.get("name") ?? ""), kind: String(f.get("kind")),
      // A new product gets its barcode from the server; an edit sends one only to replace it (empty keeps it).
      ...(supply
        ? { ...(rawEan && rawEan !== supply.ean && { ean: rawEan }), unitCostCents: cents, minStock: min ? asNumber(min) : null }
        : { ...(cents !== null && { unitCostCents: cents }), ...(min && { minStock: asNumber(min) }) }),
    };
    const body = v.check(supply ? updateSupplyBody : createSupplyBody, raw, form);
    if (!body) return;
    setPending(true);
    const r = await api<Supply & { code?: string }>(supply ? `/api/logistics/supplies/${supply.id}` : "/api/logistics/supplies", { method: supply ? "PATCH" : "POST", body });
    setPending(false);
    if (!r.ok) {
      if (r.status === 409) return setTaken(true);
      v.fromServer(r.data);
      return toast({ tone: "error", text: t("error") });
    }
    if (supply) toast({ text: t("saved") });
    router.refresh();
    onDone(r.data);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; ifOnline(() => void submit(form)); }} className="grid gap-4" noValidate>
      <Field id={`supply-name-${id}`} name="name" label={t("name")} placeholder={t("namePlaceholder")} aria-required="true" maxLength={80} defaultValue={supply?.name}
        error={v.error("name", t("nameError"))} />
      <label className="grid gap-1.5 text-sm font-medium">{t("kindLabel")}
        <select name="kind" defaultValue={supply?.kind ?? "flyer"} className={inputClass}>{SUPPLY_KINDS.map((k) => <option key={k} value={k}>{t(`kind.${k}`)}</option>)}</select>
      </label>
      {supply ? (
        <Field id={`supply-ean-${id}`} name="ean" label={t("ean")} hint={t("eanHint")} inputMode="numeric" maxLength={20} defaultValue={supply.ean ?? ""}
          error={v.error("ean", t("eanError")) ?? (taken ? t("eanTaken") : undefined)} />
      ) : <p className="text-sm text-muted-foreground">{t("eanAuto")}</p>}
      <MoneyField id={`supply-cost-${id}`} name="cost" label={t("cost")} defaultValue={supply?.unitCostCents != null ? String(supply.unitCostCents / 100).replace(".", ",") : undefined}
        error={v.error("unitCostCents", t("costError"))} />
      <Field id={`supply-min-${id}`} name="minStock" label={t("minStock")} hint={t("minStockHint")} inputMode="numeric" maxLength={7} defaultValue={supply?.minStock?.toString() ?? ""}
        error={v.error("minStock", t("minStockError"))} />
      <Button type="submit" disabled={pending}>{t(supply ? "save" : "submit")}</Button>
    </form>
  );
}
