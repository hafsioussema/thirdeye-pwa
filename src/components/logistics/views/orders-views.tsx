"use client";

import { ArrowLeft, CalendarDays, ChevronRight, ClipboardCheck, ExternalLink, Minus, PackageOpen, Plus, ScanLine, Trash2, Truck, Undo2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { createOrderBody, ORDER_STATUSES, type Order, type OrderStatus } from "@/lib/logistics/delivery-schemas";
import { ASSET_CATEGORIES, type AssetCategory } from "@/lib/logistics/schemas";
import type { SupplyOption } from "@/lib/logistics/supply-schemas";
import { cn } from "@/lib/utils";
import { OrderBadge } from "../badges";
import { keepInUrl, LLink, useLogisticsNav } from "../nav";
import type { PlaceOption } from "../passport-actions";
import { PrintButton } from "../print-button";
import { QrScanBox, type Beep, type ScanFeedback } from "../qr-camera";
import { ListTools, NumberStepper, plain } from "../inputs";
import { pickInCopy } from "../offline-store";
import { queueAction, useOfflineData, useOnlineOnly } from "../use-offline";
import { FieldError, useChecks } from "../validation";

const dayFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const whenFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
export const shortDay = (iso: string) => dayFmt.format(new Date(`${iso}T00:00:00Z`));
const money = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";
const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";
const totalOf = (o: Order) => o.lines.reduce((n, l) => n + l.quantity, 0) + (o.supplies ?? []).length;
const doneOf = (o: Order) => o.lines.reduce((n, l) => n + Math.min(l.picked, l.quantity), 0) + (o.supplies ?? []).filter((s) => s.prepared >= s.quantity).length;
const num = new Intl.NumberFormat("fr-FR");

export type { SupplyOption } from "@/lib/logistics/supply-schemas";
/** A campaign of the brand an order can serve (module 2): its costs go to that campaign's budget. */
export type CampaignOption = { id: string; name: string; startsAt: string; endsAt: string };

/** A new order to open filled in (from "Order" on a product running out): its site and consumables. */
export type OrderPreset = { siteId?: string; supplies: { supplyId: string; quantity: number }[]; campaignId?: string };

/** Statuses a return reads differently: the pieces come back, they are not delivered. */
const RETURN_LABELS = { ready: true, in_transit: true, delivered: true, delivered_issues: true, cancelled: true } as const;

/** Lot 2: the orders, searched, filtered by status and sorted on the phone (the status is kept in the URL). */
type OrderSort = "period" | "recent" | "site" | "status";
const ORDER_SORT: Record<OrderSort, (a: Order, b: Order) => number> = {
  period: (a, b) => a.from.localeCompare(b.from) || a.site.name.localeCompare(b.site.name, "fr"),
  recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  site: (a, b) => a.site.name.localeCompare(b.site.name, "fr") || a.from.localeCompare(b.from),
  status: (a, b) => ORDER_STATUSES.indexOf(a.status) - ORDER_STATUSES.indexOf(b.status) || a.from.localeCompare(b.from),
};

export function OrdersView({ orders: every, places, status: initialStatus, supplies = [], preset, campaigns = [] }: {
  orders: Order[]; places: PlaceOption[]; status?: OrderStatus; supplies?: SupplyOption[]; preset?: OrderPreset; campaigns?: CampaignOption[];
}) {
  const t = useTranslations("App.logistics");
  const [status, setStatus] = React.useState(initialStatus);
  const deliveries = every.filter((o) => (o.kind ?? "delivery") === "delivery"); // returns have their own page
  const all = status ? deliveries.filter((o) => o.status === status) : deliveries;
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<OrderSort>("period");
  const q = plain(query.trim());
  const orders = all.filter((o) => !q || plain(`${o.number} ${o.site.name} ${o.site.city} ${o.depot.name}`).includes(q)).sort(ORDER_SORT[sort]);
  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("title")}</LLink></Button>
      <PageHeader className="mb-0" title={t("orders.title")} lead={t("orders.lead")} action={<NewOrderDialog places={places} supplies={supplies} preset={preset} campaigns={campaigns} />} />

      <ListTools id="orders" query={query} onQuery={setQuery} searchLabel={t("orders.search")} sort={sort} onSort={setSort} sortLabel={t("orders.sortLabel")}
        sorts={(["period", "recent", "site", "status"] as const).map((v) => ({ value: v, label: t(`orders.sorts.${v}`) }))}>
        <label className="grid gap-1.5 text-sm font-medium">
          {t("orders.filter")}
          <select value={status ?? ""} onChange={(e) => {
            const next = (e.target.value || undefined) as OrderStatus | undefined;
            setStatus(next);
            keepInUrl(next ? `/app/logistique/commandes?status=${next}` : "/app/logistique/commandes");
          }} className={selectClass}>
            <option value="">{t("orders.all")}</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{t(`orders.status.${s}`)}</option>)}
          </select>
        </label>
      </ListTools>

      {orders.length === 0 && all.length > 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("orders.noMatch")}</p>
      ) : orders.length === 0 ? (
        <div className="grid justify-items-start gap-2 rounded-lg border border-dashed border-input bg-card p-6">
          <h2 className="text-xl font-semibold">{t("orders.empty")}</h2>
          <p className="max-w-[56ch] text-muted-foreground">{t("orders.emptyText")}</p>
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {orders.map((o) => {
            const picked = doneOf(o);
            return (
              <li key={o.id}>
                <Card className="relative grid gap-2 p-4 transition-colors hover:bg-muted/40">
                  <div className="flex items-start justify-between gap-3 pe-6">
                    <div className="grid min-w-0 gap-0.5">
                      <h2 className="truncate font-semibold">
                        <LLink href={`/app/logistique/commandes/${o.id}`} className="rounded-sm after:absolute after:inset-0 after:content-['']" aria-label={t("orders.open", { number: o.number })}>{o.site.name}</LLink>
                      </h2>
                      <p className="text-sm text-muted-foreground"><span className="font-mono tracking-wider">{o.number}</span> · {t("orders.period", { from: shortDay(o.from), to: shortDay(o.to) })}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <OrderBadge status={o.status} label={t(`orders.status.${o.status}`)} />
                    {o.tour && <span className="inline-flex items-center gap-1 text-sm text-muted-foreground"><Truck className="size-4" aria-hidden="true" />{t("orders.detail.tour", { date: shortDay(o.tour.date) })}</span>}
                  </div>
                  {["confirmed", "preparing", "ready"].includes(o.status) && (
                    <div className="grid gap-1">
                      <div className="h-1.5 overflow-hidden rounded-pill bg-muted" aria-hidden="true"><div className="h-full rounded-pill bg-primary" style={{ width: `${Math.round((picked / Math.max(1, totalOf(o))) * 100)}%` }} /></div>
                      <p className="tabular-nums text-sm text-muted-foreground">{t("orders.progress", { picked, total: totalOf(o) })}</p>
                    </div>
                  )}
                  <ChevronRight className="absolute end-3 top-4 size-5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * "New order": a site, the depot it leaves from, the period, a quantity per category and per consumable (lot 5). With
 * `preset` it opens at once, filled in (a product running out on a site).
 */
function NewOrderDialog({ places, supplies, preset, campaigns }: { places: PlaceOption[]; supplies: SupplyOption[]; preset?: OrderPreset; campaigns: CampaignOption[] }) {
  const t = useTranslations("App.logistics");
  const go = useLogisticsNav();
  const ifOnline = useOnlineOnly();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const sites = places.filter((p) => p.kind === "site");
  const depots = places.filter((p) => p.kind === "depot");
  const today = new Date().toISOString().slice(0, 10);
  const [round, setRound] = React.useState(0);
  const [lines, setLines] = React.useState<{ category: AssetCategory; quantity: number }[]>([{ category: "rollup", quantity: 1 }]);
  const [wanted, setWanted] = React.useState<{ supplyId: string; quantity: number }[]>([]);
  const [siteId, setSiteId] = React.useState("");
  const [campaignId, setCampaignId] = React.useState("");
  const [toDefault, setToDefault] = React.useState(today);
  const v = useChecks();
  const [depotId, setDepotId] = React.useState("");
  const [from, setFrom] = React.useState(today);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  function open(p?: OrderPreset) {
    setLines(p?.supplies.length ? [] : [{ category: "rollup", quantity: 1 }]);
    // From a campaign's page: that campaign, and its dates (from today at the earliest).
    const c = campaigns.find((x) => x.id === p?.campaignId);
    setCampaignId(c?.id ?? "");
    const start = c && c.startsAt.slice(0, 10) > today ? c.startsAt.slice(0, 10) : today;
    const end = c ? c.endsAt.slice(0, 10) : start;
    setWanted(p?.supplies.filter((s) => supplies.some((x) => x.id === s.supplyId)) ?? []);
    setSiteId(sites.find((s) => s.id === p?.siteId)?.id ?? sites[0]?.id ?? "");
    // A preset leaves from the depot that has the most of its first product.
    const stock = supplies.find((s) => s.id === p?.supplies[0]?.supplyId)?.depots ?? {};
    setDepotId([...depots].sort((a, b) => (stock[b.id] ?? 0) - (stock[a.id] ?? 0))[0]?.id ?? "");
    setFrom(start);
    setToDefault(end > start ? end : start);
    setError(null);
    v.clear();
    setRound((n) => n + 1);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const note = String(f.get("note") ?? "").trim();
    setError(null);
    const body = v.check(createOrderBody, { siteId, depotId, from: String(f.get("from") ?? ""), to: String(f.get("to") ?? ""), lines, ...(wanted.length && { supplies: wanted }), ...(campaignId && { campaignId }), ...(note && { note }) }, e.currentTarget);
    if (!body) return;
    setPending(true);
    const r = await api<Order>("/api/logistics/orders", { method: "POST", body });
    setPending(false);
    if (!r.ok) { v.fromServer(r.data); return setError(t("orders.form.error")); }
    dialog.current?.close();
    go(`/app/logistique/commandes/${r.data.id}`);
  }

  const free = (current: AssetCategory) => ASSET_CATEGORIES.filter((c) => c === current || !lines.some((l) => l.category === c));
  const freeSupplies = (current: string) => supplies.filter((s) => s.id === current || !wanted.some((w) => w.supplyId === s.id));
  const nameOf = (id: string) => supplies.find((s) => s.id === id)?.name ?? "";

  // Opened from "Order" on a product running out: once, filled in.
  const opened = React.useRef(false);
  React.useEffect(() => {
    if (!preset || opened.current) return;
    opened.current = true;
    keepInUrl("/app/logistique/commandes"); // opened once: Back or a refresh does not open it again
    queueMicrotask(() => open(preset));
  });

  return (
    <>
      <Button onClick={() => ifOnline(() => open())}><Plus aria-hidden="true" />{t("orders.new")}</Button>
      <dialog ref={dialog} aria-labelledby="new-order-title" className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border">
        <div className="grid gap-5 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="new-order-title" className="text-xl font-semibold">{t("orders.form.title")}</h2>
            <Button variant="ghost" size="icon" aria-label={t("orders.form.close")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          {!sites.length || !depots.length ? (
            <p className="text-muted-foreground">{t("orders.form.needPlaces")} <LLink href="/app/logistique/lieux" className="font-medium text-primary underline underline-offset-4">{t("nav.places")}</LLink></p>
          ) : (
            <form key={round} onSubmit={submit} className="grid gap-4" noValidate>
              <label className="grid gap-1.5 text-sm font-medium">{t("orders.form.site")}
                <select name="siteId" aria-required="true" aria-invalid={v.has("siteId") || undefined} aria-describedby="order-site-error" value={siteId} onChange={(e) => setSiteId(e.target.value)} className={selectClass}>{sites.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <FieldError id="order-site-error" message={v.error("siteId")} />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">{t("orders.form.depot")}
                <select name="depotId" aria-required="true" aria-invalid={v.has("depotId") || undefined} aria-describedby="order-depot-error" value={depotId} onChange={(e) => setDepotId(e.target.value)} className={selectClass}>{depots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <FieldError id="order-depot-error" message={v.error("depotId")} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid content-start gap-1.5 text-sm font-medium">{t("orders.form.from")}<input type="date" name="from" aria-required="true" aria-invalid={v.has("from") || undefined} aria-describedby="order-from-error" min={today} value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} /><FieldError id="order-from-error" message={v.error("from")} /></label>
                <label className="grid content-start gap-1.5 text-sm font-medium">{t("orders.form.to")}<input type="date" name="to" aria-required="true" aria-invalid={v.has("to") || undefined} aria-describedby="order-to-error" min={from} defaultValue={toDefault > from ? toDefault : from} key={`${from}-${toDefault}`} className={inputClass} /><FieldError id="order-to-error" message={v.error("to")} /></label>
              </div>
              <fieldset className="grid min-w-0 gap-2">
                <legend className="mb-1.5 text-sm font-medium">{t("orders.form.lines")}</legend>
                <FieldError id="order-lines-error" message={v.error("lines", lines.length ? t("orders.form.linesError") : t("orders.form.nothing"))} />
                {lines.map((l, i) => (
                  <div key={i} className="flex items-end gap-2">
                    <label className="grid min-w-0 flex-1 gap-1 text-sm"><span className="sr-only">{t("orders.form.category")}</span>
                      <select value={l.category} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, category: e.target.value as AssetCategory } : x)))} className={selectClass}>
                        {free(l.category).map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
                      </select>
                    </label>
                    <div className="w-40">
                      <NumberStepper id={`line-${i}`} label={`${t("orders.form.quantity")} : ${t(`category.${l.category}`)}`} labelHidden min={1} max={200} value={l.quantity}
                        onChange={(n) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: n } : x)))} />
                    </div>
                    <Button type="button" variant="ghost" size="icon" disabled={lines.length === 1 && !wanted.length} aria-label={t("orders.form.removeLine", { category: t(`category.${l.category}`) })} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>
                  </div>
                ))}
                {lines.length < ASSET_CATEGORIES.length && (
                  <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setLines((ls) => [...ls, { category: ASSET_CATEGORIES.find((c) => !ls.some((x) => x.category === c))!, quantity: 1 }])}>
                    <Plus aria-hidden="true" />{t("orders.form.addLine")}
                  </Button>
                )}
              </fieldset>
              {supplies.length > 0 && (
                <fieldset className="grid min-w-0 gap-2">
                  <legend className="mb-1.5 text-sm font-medium">{t("orders.form.supplies")}</legend>
                  <FieldError id="order-supplies-error" message={v.error("supplies")} />
                  {wanted.map((w, i) => (
                    <div key={i} className="flex items-end gap-2">
                      <label className="grid min-w-0 flex-1 gap-1 text-sm"><span className="sr-only">{t("orders.form.supply")}</span>
                        <select value={w.supplyId} onChange={(e) => setWanted((ws) => ws.map((x, j) => (j === i ? { ...x, supplyId: e.target.value } : x)))} className={selectClass}>
                          {freeSupplies(w.supplyId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </label>
                      <div className="w-48">
                        <NumberStepper id={`supply-line-${i}`} label={`${t("orders.form.quantity")} : ${nameOf(w.supplyId)}`} labelHidden min={1} max={100000} value={w.quantity}
                          onChange={(n) => setWanted((ws) => ws.map((x, j) => (j === i ? { ...x, quantity: n } : x)))} />
                      </div>
                      <Button type="button" variant="ghost" size="icon" disabled={!lines.length && wanted.length === 1} aria-label={t("orders.form.removeLine", { category: nameOf(w.supplyId) })} onClick={() => setWanted((ws) => ws.filter((_, j) => j !== i))}><Trash2 /></Button>
                    </div>
                  ))}
                  {wanted.length < supplies.length && (
                    <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setWanted((ws) => [...ws, { supplyId: supplies.find((s) => !ws.some((x) => x.supplyId === s.id))!.id, quantity: 100 }])}>
                      <Plus aria-hidden="true" />{t("orders.form.addSupply")}
                    </Button>
                  )}
                </fieldset>
              )}
              {campaigns.length > 0 && (
                <label className="grid gap-1.5 text-sm font-medium">{t("orders.form.campaign")}
                  <select name="campaignId" value={campaignId} onChange={(e) => setCampaignId(e.target.value)} aria-describedby="order-campaign-hint order-campaign-error" aria-invalid={v.has("campaignId") || undefined} className={selectClass}>
                    <option value="">{t("orders.form.noCampaign")}</option>
                    {campaigns.map((c) => <option key={c.id} value={c.id}>{t("orders.form.campaignOption", { name: c.name, from: shortDay(c.startsAt.slice(0, 10)), to: shortDay(c.endsAt.slice(0, 10)) })}</option>)}
                  </select>
                  <span id="order-campaign-hint" className="font-normal text-muted-foreground">{t("orders.form.campaignHint")}</span>
                  <FieldError id="order-campaign-error" message={v.error("campaignId")} />
                </label>
              )}
              <label className="grid gap-1.5 text-sm font-medium">{t("orders.form.note")}<input name="note" maxLength={280} aria-invalid={v.has("note") || undefined} aria-describedby="order-note-error" className={inputClass} /><FieldError id="order-note-error" message={v.error("note")} /></label>
              {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("orders.form.cancel")}</Button>
                <Button type="submit" disabled={pending}>{t("orders.form.create")}</Button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}

/** The QR of a delivery note, drawn in the browser. */
function ReceptionQr({ path, className }: { path: string; className?: string }) {
  const [svg, setSvg] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    // The SVG comes from the qrcode library and encodes our own URL: safe to inline.
    void QRCode.toString(`${window.location.origin}${path}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => { if (live) setSvg(s); });
    return () => { live = false; };
  }, [path]);
  return svg ? <div className={cn("bg-white [&_svg]:size-full", className)} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className={cn("animate-pulse bg-muted motion-reduce:animate-none", className)} aria-hidden="true" />;
}

/**
 * One order: what is asked and what is prepared, the delivery note with its reception QR (printable), and once received,
 * what arrived, the photos and the incidents.
 */
export function OrderView({ order, campaigns }: { order: Order; campaigns?: CampaignOption[] }) {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const [cancelling, setCancelling] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const isReturn = order.kind === "return";
  const preparing = !isReturn && ["confirmed", "preparing", "ready"].includes(order.status);
  const cancellable = order.status === "draft" || preparing || (isReturn && order.status === "ready");
  const label = (status: OrderStatus) => t(isReturn && status in RETURN_LABELS ? `returns.status.${status as keyof typeof RETURN_LABELS}` : `orders.status.${status}`);
  const [losing, setLosing] = React.useState<string | null>(null);

  async function declareLost(code: string) {
    const r = await api("/api/logistics/assets/moves", { method: "POST", body: { codes: [code], to: { status: "lost" }, note: t("returns.lostNote", { number: order.number }) } });
    setLosing(null);
    toast(r.ok ? { text: t("returns.lostDone", { code }) } : { tone: "error", text: t("orders.detail.error") });
    if (r.ok) router.refresh();
  }

  async function patch(body: Record<string, unknown>, ok: string) {
    setBusy(true);
    const r = await api(`/api/logistics/orders/${order.id}`, { method: "PATCH", body });
    setBusy(false);
    setCancelling(false);
    toast(r.ok ? { text: ok } : { tone: "error", text: t("orders.detail.error") });
    if (r.ok) router.refresh();
  }

  async function putBack(code: string) {
    const r = await api(`/api/logistics/orders/${order.id}/pick`, { method: "POST", body: { codes: [code], batchId: crypto.randomUUID(), remove: true } });
    if (!r.ok) return toast({ tone: "error", text: t("orders.detail.error") });
    router.refresh();
  }

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start print:hidden"><LLink href={isReturn ? "/app/logistique/retours" : "/app/logistique/commandes"}><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t(isReturn ? "returns.title" : "orders.detail.back")}</LLink></Button>

      <header className="grid gap-3 print:hidden">
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{isReturn ? t("returns.detailTitle", { site: order.site.name }) : order.site.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-border bg-card px-3 py-1 font-mono text-lg font-semibold tracking-[0.2em]">{order.number}</span>
          <OrderBadge status={order.status} label={label(order.status)} />
          <span className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarDays className="size-4" aria-hidden="true" />{isReturn ? t("returns.pickup", { date: shortDay(order.from), depot: order.depot.name }) : t("orders.period", { from: shortDay(order.from), to: shortDay(order.to) })}</span>
        </div>
        {order.note && <p className="text-muted-foreground">{order.note}</p>}
        {campaigns && (campaigns.length > 0 || order.campaignId) && (
          <label className="grid max-w-md gap-1.5 text-sm font-medium">{t("orders.form.campaign")}
            <select value={order.campaignId ?? ""} disabled={busy} onChange={(e) => { const id = e.target.value || null; ifOnline(() => void patch({ campaignId: id }, t("orders.detail.campaignSaved"))); }} aria-describedby="order-campaign-hint" className={selectClass}>
              <option value="">{t("orders.form.noCampaign")}</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <span id="order-campaign-hint" className="font-normal text-muted-foreground">{t("orders.form.campaignHint")}</span>
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {order.status === "draft" && <Button disabled={busy} onClick={() => ifOnline(() => patch({ status: "confirmed" }, t("orders.detail.confirmed")))}><ClipboardCheck aria-hidden="true" />{t("orders.detail.confirm")}</Button>}
          {preparing && <Button asChild><LLink href={`/app/logistique/commandes/${order.id}/preparer`}><ScanLine aria-hidden="true" />{t("orders.detail.prepare")}</LLink></Button>}
          {order.tour && <Button variant="outline" asChild><LLink href={`/app/logistique/tournees/${order.tour.id}`}><Truck aria-hidden="true" />{t("orders.detail.tour", { date: shortDay(order.tour.date) })}</LLink></Button>}
          {cancellable && (cancelling
            ? <Button variant="destructive" disabled={busy} onClick={() => ifOnline(() => patch({ status: "cancelled" }, t(isReturn ? "returns.cancelled" : "orders.detail.cancelled")))}>{t("orders.detail.cancelSure")}</Button>
            : <Button variant="ghost" className="text-danger" onClick={() => setCancelling(true)}>{t(isReturn ? "returns.cancel" : "orders.detail.cancel")}</Button>)}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start print:block">
        <div className="grid gap-6 print:hidden">
          {order.lines.length > 0 && <section aria-labelledby="lines-title" className="grid gap-3">
            <h2 id="lines-title" className="text-lg font-semibold">{isReturn ? t("returns.lines") : preparing ? t("orders.detail.lines") : t("orders.form.lines")}</h2>
            <ul className="grid gap-2">
              {order.lines.map((l) => {
                const done = l.picked >= l.quantity;
                return (
                  <li key={l.category} className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-4 py-3">
                    <span className="font-medium">{t(`category.${l.category}`)}</span>
                    <span className={cn("tabular-nums text-sm font-semibold", done ? "text-success" : "text-muted-foreground")}>{l.picked} / {l.quantity}</span>
                  </li>
                );
              })}
            </ul>
          </section>}

          {(order.supplies ?? []).length > 0 && (
            <section aria-labelledby="supplies-title" className="grid gap-3">
              <h2 id="supplies-title" className="text-lg font-semibold">{t("orders.form.supplies")}</h2>
              <ul className="grid gap-2">
                {(order.supplies ?? []).map((s) => (
                  <li key={s.id} className="grid gap-0.5 rounded-md border border-border bg-card px-4 py-3">
                    <span className="flex flex-wrap items-center justify-between gap-3">
                      <span className="font-medium">{s.name}</span>
                      <span className={cn("tabular-nums text-sm font-semibold", s.prepared >= s.quantity ? "text-success" : "text-muted-foreground")}>{num.format(s.prepared)} / {num.format(s.quantity)}</span>
                    </span>
                    {s.received !== null && <span className="text-sm text-muted-foreground">{t("orders.detail.suppliesReceived", { n: num.format(s.received) })}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(order.lines.length > 0 || order.picked.length > 0) && <section aria-labelledby="picked-title" className="grid gap-3">
            <h2 id="picked-title" className="flex items-baseline gap-2 text-lg font-semibold">{t(isReturn ? "returns.pieces" : "orders.detail.picked")}<span className="tabular-nums text-sm font-medium text-muted-foreground">{order.picked.length}</span></h2>
            {order.picked.length === 0 ? <p className="text-muted-foreground">{t("orders.detail.nonePicked")}</p> : (
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {order.picked.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-1.5">
                    <LLink href={`/app/logistique/m/${a.code}`} className="flex min-h-11 min-w-0 items-center gap-2 rounded-sm"><span className="font-mono tracking-wider">{a.code}</span><span className="truncate text-sm text-muted-foreground">{a.name}</span></LLink>
                    {preparing && <Button variant="ghost" size="icon" aria-label={t("orders.detail.putBack", { code: a.code })} onClick={() => ifOnline(() => void putBack(a.code))}><Undo2 /></Button>}
                  </li>
                ))}
              </ul>
            )}
          </section>}

          {order.reception && (
            <section aria-labelledby="reception-title" className="grid gap-3">
              <h2 id="reception-title" className="text-lg font-semibold">{t(isReturn ? "returns.check" : "orders.detail.reception")}</h2>
              <p className="text-muted-foreground">{t("orders.detail.receivedBy", { date: whenFmt.format(new Date(order.reception.at)), by: order.reception.by })}</p>
              {order.incidents.length === 0 ? <p className="font-medium text-success">{t("orders.detail.noIncident")}</p> : (
                <ul className="grid gap-1.5" aria-label={t("orders.detail.incidents")}>
                  {order.incidents.map((i, n) => {
                    const piece = i.type === "missing" ? order.picked.find((a) => a.code === i.code) : undefined;
                    const lost = piece && piece.status !== "lost" && piece.status !== "depot" && !piece.retiredAt;
                    return (
                    <li key={n} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm">
                      <span className="font-semibold text-danger">{t(`orders.incident.${i.type}`)}</span>
                      {i.code && <span className="font-mono tracking-wider">{i.code}</span>}
                      {i.quantity != null && <span className="tabular-nums font-semibold">{t("orders.detail.howMany", { n: num.format(i.quantity) })}</span>}
                      {i.name && <span>{i.name}</span>}
                      {i.note && <span className="text-muted-foreground">{i.note}</span>}
                      {i.photoId && <a href={`/api/logistics/photos/${i.photoId}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 sm:min-h-0">{t("orders.detail.incidentPhoto")}</a>}
                      {piece?.status === "lost" && <span className="font-medium">{t("status.lost")}</span>}
                      {lost && (losing === i.code
                        ? <Button size="sm" variant="destructive" onClick={() => ifOnline(() => void declareLost(i.code))}>{piece.valueCents === null ? t("returns.lostSure") : t("returns.lostSureValue", { amount: money.format(piece.valueCents / 100) })}</Button>
                        : <Button size="sm" variant="outline" onClick={() => setLosing(i.code)}>{t("returns.lost")}</Button>)}
                    </li>
                    );
                  })}
                </ul>
              )}
              {order.reception.photoIds.length > 0 && (
                <div className="grid gap-2">
                  <h3 className="font-medium">{t("orders.detail.photos")}</h3>
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {order.reception.photoIds.map((id, n) => (
                      <li key={id}>
                        <a href={`/api/logistics/photos/${id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border border-border">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/logistics/photos/${id}`} alt={t("orders.detail.photo", { n: n + 1 })} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
          {order.costCents !== null && <p className="tabular-nums text-muted-foreground">{t("orders.detail.cost", { amount: money.format(order.costCents / 100) })}</p>}
        </div>

        {order.receptionPath && (
          <aside aria-labelledby="note-title" className="grid content-start gap-3">
            {/* On paper only the delivery note prints: the rest of the page carries print:hidden. */}
            <Card className="grid gap-3 p-4 print:border-0 print:p-0">
              <h2 id="note-title" className="text-lg font-semibold">{t(isReturn ? "returns.check" : "orders.detail.deliveryNote")} <span className="font-mono tracking-wider">{order.number}</span></h2>
              <dl className="grid gap-1 text-sm">
                <div className="flex gap-2"><dt className="shrink-0 text-muted-foreground">{t("orders.detail.site")}</dt><dd className="font-medium">{order.site.name}{order.site.address && `, ${order.site.address}`}{order.site.city && `, ${order.site.city}`}</dd></div>
                <div className="flex gap-2"><dt className="shrink-0 text-muted-foreground">{t("orders.detail.depot")}</dt><dd>{order.depot.name}</dd></div>
                <div className="flex gap-2"><dt className="shrink-0 text-muted-foreground"><CalendarDays className="inline size-4" aria-label={t("orders.form.from")} /></dt><dd>{t("orders.period", { from: shortDay(order.from), to: shortDay(order.to) })}</dd></div>
              </dl>
              <ReceptionQr path={order.receptionPath} className="mx-auto size-44 rounded-md p-1" />
              <p className="text-sm text-muted-foreground">{t(isReturn ? "returns.qrHint" : "orders.detail.qrHint")}</p>
              <ul className="hidden gap-1 border-t border-border pt-2 text-sm print:grid">
                {order.picked.map((a) => <li key={a.id}><span className="font-mono">{a.code}</span> {a.name}</li>)}
                {(order.supplies ?? []).map((s) => <li key={s.id}><span className="tabular-nums">{num.format(s.prepared)} ×</span> {s.name}</li>)}
              </ul>
              <p className="hidden pt-8 text-sm print:block">{t("orders.detail.signature")} : ______________________</p>
              <div className="flex flex-wrap gap-2 print:hidden">
                {!isReturn && <PrintButton label={t("orders.detail.print")} />}
                <Button variant="outline" asChild><a href={order.receptionPath} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{t(isReturn ? "returns.openCheck" : "orders.detail.openReception")}</a></Button>
              </div>
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
}

type Refusal = { code: string; reason: string; status?: string; place?: string };
type PickResult = { order: Order; picked: string[]; removed: string[]; refused: Refusal[]; alreadyApplied: boolean };
type LogEntry = { code: string; ok: boolean; text: string; at: number; here?: boolean };

/**
 * Picking in the depot: scan the pieces; the screen says at once whether each one was taken, and what is left. A piece
 * recorded elsewhere (its arrival was never scanned) can be taken anyway: "it is here" puts it back in the depot first.
 * One line per code: a label kept in front of the camera does not fill the list.
 */
export function PickView({ order: initial }: { order: Order }) {
  const t = useTranslations("App.logistics");
  const toast = useToast();
  const [order, setOrder] = React.useState(initial);
  const [log, setLog] = React.useState<LogEntry[]>([]);
  const copy = useOfflineData();
  const orderRef = React.useRef(order);
  const copyRef = React.useRef(copy);
  React.useEffect(() => { orderRef.current = order; copyRef.current = copy; }, [order, copy]);
  const logRef = React.useRef(log);
  React.useEffect(() => { logRef.current = log; }, [log]);

  const say = React.useCallback((e: Omit<LogEntry, "at">) => setLog((l) => [{ ...e, at: Date.now() }, ...l.filter((x) => x.code !== e.code)].slice(0, 30)), []);
  const why = React.useCallback((r: Refusal) => (r.reason === "wrong_place" && r.status
    ? t("orders.pick.recorded", { where: [t(`status.${r.status}`), r.place].filter(Boolean).join(" · ") })
    : t(`orders.pick.refused.${r.reason}`)), [t]);

  const send = React.useCallback(async (code: string, here: boolean, beep?: Beep) => {
    const batchId = crypto.randomUUID();
    const r = await api<PickResult>(`/api/logistics/orders/${initial.id}/pick`, { method: "POST", body: { codes: [code], batchId, ...(here && { here: true }) } });
    if (retryLater(r)) {
      // No network: checked against the copy on the phone with the server's rules, kept, and sent once when it is back.
      const q = { kind: "pick" as const, batchId, orderId: initial.id, codes: [code], ...(here && { here: true }), at: new Date().toISOString() };
      const c = copyRef.current;
      const local = pickInCopy(orderRef.current, q, c?.orders ?? [], new Map((c?.assets ?? []).map((a) => [a.code, a])));
      const no = local.refused[0];
      beep?.(no ? "unknown" : "pending");
      if (no) return say({ code, ok: false, text: why(no), here: no.reason === "wrong_place" });
      queueAction(q);
      setOrder(local.order);
      return say({ code, ok: true, text: t("orders.pick.keptOffline", { code }) });
    }
    if (!r.ok) {
      beep?.("unknown");
      return toast({ tone: "error", text: t("orders.pick.error") });
    }
    const refused = r.data.refused[0];
    beep?.(refused ? "unknown" : "ok");
    setOrder(r.data.order);
    say(refused
      ? { code, ok: false, text: why(refused), here: refused.reason === "wrong_place" }
      : { code, ok: true, text: here ? t("orders.pick.movedHere", { code }) : t("orders.pick.added", { code }) });
    if (!refused && r.data.order.status === "ready") toast({ text: t("orders.pick.ready") });
  }, [initial.id, say, t, toast, why]);

  const onCode = React.useCallback((code: string, { beep }: { beep: Beep }) => {
    const last = logRef.current.find((e) => e.code === code);
    if (last && (last.ok || Date.now() - last.at < 8000)) return; // already done, or just refused: no need to ask again
    void send(code, false, beep);
  }, [send]);

  const left = order.lines.filter((l) => l.picked < l.quantity);
  const suppliesLeft = (order.supplies ?? []).filter((s) => s.prepared < s.quantity);
  const last = log[0];
  const hereButton = (code: string) => <Button size="sm" variant="outline" className="justify-self-start bg-card text-foreground" onClick={() => void send(code, true)}>{t("orders.pick.here")}</Button>;
  const feedback: ScanFeedback | null = last ? { key: `${last.code}-${last.at}`, tone: last.ok ? "ok" : "error", text: last.ok ? last.text : `${last.code} : ${last.text}`, action: last.here ? hereButton(last.code) : undefined } : null;
  return (
    <div className="grid max-w-5xl gap-4">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href={`/app/logistique/commandes/${order.id}`}><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("orders.pick.back")}</LLink></Button>
      <PageHeader className="mb-0" title={t("orders.pick.title", { number: order.number })} lead={t("orders.pick.lead", { depot: order.depot.name })} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {order.lines.length > 0 && <div className="w-full max-w-2xl"><QrScanBox onCode={onCode} addLabel={t("orders.pick.add")} feedback={feedback} /></div>}
        <Card className="grid content-start gap-4 p-4">
          {left.length === 0 && suppliesLeft.length === 0 ? (
            <p className="flex items-center gap-2 font-semibold text-success"><PackageOpen className="size-5" aria-hidden="true" />{t("orders.pick.ready")}</p>
          ) : left.length === 0 ? (
            order.lines.length > 0 && <p className="text-sm text-muted-foreground">{t("orders.pick.piecesDone")}</p>
          ) : (
            <section aria-labelledby="left-title" className="grid gap-2">
              <h2 id="left-title" className="text-base font-semibold">{t("orders.pick.left")}</h2>
              <ul className="grid gap-1.5">
                {left.map((l) => (
                  <li key={l.category} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                    <span>{t(`category.${l.category}`)}</span>
                    <span className="flex items-center gap-1 tabular-nums font-semibold"><Minus className="size-3.5" aria-hidden="true" />{l.quantity - l.picked}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(order.supplies ?? []).length > 0 && <SupplyPicking order={order} onOrder={setOrder} />}
          {log.length > 0 && (
            <ul className="grid gap-1.5" aria-live="polite">
              {log.map((e) => (
                <li key={e.code} className={cn("grid gap-2 rounded-md px-3 py-2 text-sm", e.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
                  <span className="flex flex-wrap items-baseline gap-x-2"><span className="font-mono tracking-wider">{e.code}</span><span>{e.text}</span></span>
                  {e.here && hereButton(e.code)}
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" asChild><LLink href={`/app/logistique/commandes/${order.id}`}>{t("orders.pick.back")}</LLink></Button>
        </Card>
      </div>
    </div>
  );
}

/**
 * Lot 5: the consumables of an order, set aside in the depot by count (cartons are counted, not scanned one by one).
 * "Save" sends the numbers as they are now: sent twice, nothing changes. Needs the network.
 */
function SupplyPicking({ order, onOrder }: { order: Order; onOrder: (o: Order) => void }) {
  const t = useTranslations("App.logistics.orders.pick");
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const supplies = order.supplies ?? [];
  const [counts, setCounts] = React.useState(() => new Map(supplies.map((s) => [s.id, s.prepared])));
  const [busy, setBusy] = React.useState(false);
  const changed = supplies.some((s) => (counts.get(s.id) ?? 0) !== s.prepared);

  async function save(all = false) {
    const prepared = supplies.map((s) => ({ supplyId: s.id, quantity: all ? s.quantity : (counts.get(s.id) ?? 0) }));
    setBusy(true);
    const r = await api<Order>(`/api/logistics/orders/${order.id}/supplies`, { method: "POST", body: { prepared } });
    setBusy(false);
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    onOrder(r.data);
    setCounts(new Map(r.data.supplies.map((s) => [s.id, s.prepared])));
    toast({ text: r.data.status === "ready" ? t("ready") : t("suppliesSaved") });
  }

  return (
    <section aria-labelledby="pick-supplies" className="grid gap-3 border-t border-border pt-4">
      <h2 id="pick-supplies" className="text-base font-semibold">{t("supplies")}</h2>
      <ul className="grid gap-3">
        {supplies.map((s) => (
          <li key={s.id} className="grid gap-1">
            <NumberStepper id={`prep-${s.id}`} label={t("supplyOf", { name: s.name, total: num.format(s.quantity) })} min={0} max={s.quantity} value={counts.get(s.id) ?? 0}
              onChange={(n) => setCounts((m) => new Map(m).set(s.id, n))} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !changed} onClick={() => ifOnline(() => void save())}>{t("saveSupplies")}</Button>
        {supplies.some((s) => s.prepared < s.quantity) && <Button variant="outline" disabled={busy} onClick={() => ifOnline(() => void save(true))}>{t("allSupplies")}</Button>}
      </div>
    </section>
  );
}
