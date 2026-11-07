"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Boxes, ChevronRight, Copy, Crosshair, Flag, Link2, Map as MapIcon, MapPin, Play, Plus, Radio, Route, Truck, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { createTourBody, ORDER_KINDS, updateTourBody, TOUR_STATUSES, type LoadInput, type Order, type OrderKind, type Tour, type TourPath, type TourStatus } from "@/lib/logistics/delivery-schemas";
import { loadFromOrders } from "@/lib/logistics/load-plan";
import { cn } from "@/lib/utils";
import { OrderBadge, TourBadge } from "../badges";
import { MapBoundary } from "../map/map-boundary";
import { ListTools, MoneyField, PhoneField, plain, toCents } from "../inputs";
import { CargoField, type CargoValue } from "../load/cargo-field";
import { LoadEstimate, LoadPlanView } from "../load/load-view";
import { LLink, useLogisticsNav } from "../nav";
import type { PlaceOption } from "../passport-actions";
import { useOnline, useOnlineOnly } from "../use-offline";
import { FieldError, useChecks } from "../validation";
import { shortDay } from "./orders-views";

const LiveMap = dynamic(() => import("../map/live-map"), { ssr: false, loading: () => <div className="absolute inset-0 animate-pulse bg-muted" /> });
const POLL_MS = 5_000;
const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const inputClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

/** Lot 2: delivery runs, latest first. */
type TourSort = "recent" | "oldest" | "driver";
const TOUR_SORT: Record<TourSort, (a: Tour, b: Tour) => number> = {
  recent: (a, b) => b.date.localeCompare(a.date),
  oldest: (a, b) => a.date.localeCompare(b.date),
  driver: (a, b) => a.driverName.localeCompare(b.driverName, "fr") || b.date.localeCompare(a.date),
};

export function ToursView({ tours: all, readyOrders, depots, ai = false }: { tours: Tour[]; readyOrders: Order[]; depots: PlaceOption[]; ai?: boolean }) {
  const t = useTranslations("App.logistics");
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState<TourStatus | "">("");
  const [sort, setSort] = React.useState<TourSort>("recent");
  const q = plain(query.trim());
  const tours = all
    .filter((x) => (!status || x.status === status) && (!q || plain(`${x.driverName} ${x.vehicle} ${x.depot.name} ${x.stops.map((s) => s.site.name).join(" ")}`).includes(q)))
    .sort(TOUR_SORT[sort]);
  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("title")}</LLink></Button>
      <PageHeader className="mb-0" title={t("tours.title")} lead={t("tours.lead")} action={<NewTourDialog readyOrders={readyOrders} depots={depots} ai={ai} />} />
      {all.length > 0 && (
        <ListTools id="tours" query={query} onQuery={setQuery} searchLabel={t("tours.search")} sort={sort} onSort={setSort} sortLabel={t("tours.sortLabel")}
          sorts={(["recent", "oldest", "driver"] as const).map((v) => ({ value: v, label: t(`tours.sorts.${v}`) }))}>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("tours.statusLabel")}
            <select value={status} onChange={(e) => setStatus(e.target.value as TourStatus | "")} className={inputClass}>
              <option value="">{t("tours.allStatuses")}</option>
              {TOUR_STATUSES.map((s) => <option key={s} value={s}>{t(`tours.status.${s}`)}</option>)}
            </select>
          </label>
        </ListTools>
      )}
      {tours.length === 0 && all.length > 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("tours.noMatch")}</p>
      ) : tours.length === 0 ? (
        <div className="grid justify-items-start gap-2 rounded-lg border border-dashed border-input bg-card p-6">
          <h2 className="text-xl font-semibold">{t("tours.empty")}</h2>
          <p className="max-w-[56ch] text-muted-foreground">{t("tours.emptyText")}</p>
          <Button variant="outline" asChild><LLink href="/app/logistique/commandes">{t("orders.title")}</LLink></Button>
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {tours.map((tour) => (
            <li key={tour.id}>
              <Card className="relative grid gap-2 p-4 transition-colors hover:bg-muted/40">
                <h2 className="pe-6 font-semibold">
                  <LLink href={`/app/logistique/tournees/${tour.id}`} className="rounded-sm after:absolute after:inset-0 after:content-['']" aria-label={t("tours.open", { date: shortDay(tour.date) })}>
                    {shortDay(tour.date)} · {tour.driverName}
                  </LLink>
                </h2>
                <p className="text-sm text-muted-foreground">{tour.vehicle} · {t("tours.stops", { count: tour.stops.length })} · <span className="tabular-nums">{t("tours.km", { km: tour.distanceKm })}</span></p>
                <div className="flex flex-wrap items-center gap-2"><TourBadge status={tour.status} label={t(`tours.status.${tour.status}`)} />{tour.kind === "return" && <span className="text-sm font-medium">{t("tours.form.kinds.return")}</span>}</div>
                <ChevronRight className="absolute end-3 top-4 size-5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The cargo as sent: an empty typed model is no model. */
const cargoBody = (c: CargoValue) => ({ ...c, model: c.model?.trim() || null });

/** "New run": a date, the depot, the van and driver, and the ready orders of that depot, with how full the van gets. */
function NewTourDialog({ readyOrders, depots, ai }: { readyOrders: Order[]; depots: PlaceOption[]; ai: boolean }) {
  const t = useTranslations("App.logistics");
  const go = useLogisticsNav();
  const ifOnline = useOnlineOnly();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [round, setRound] = React.useState(0);
  // Ready orders not on a run yet, per depot; the form opens on the first depot that has some.
  const [kind, setKind] = React.useState<OrderKind>("delivery");
  const readyIn = (id: string, k = kind) => readyOrders.filter((o) => o.depot.id === id && !o.tour && (o.kind ?? "delivery") === k);
  const firstDepot = (depots.find((d) => readyIn(d.id).length) ?? depots[0])?.id ?? "";
  const [depotId, setDepotId] = React.useState(firstDepot);
  const [chosen, setChosen] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const v = useChecks();
  const [pending, setPending] = React.useState(false);
  const [cargo, setCargo] = React.useState<CargoValue | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const here = readyIn(depotId);
  // The stops are put in order on creation; until then each chosen order counts as its own stop.
  const estimate = loadFromOrders(kind, cargo, [...chosen].map((orderId, i) => ({ orderId, seq: i + 1 })), here);

  function open() {
    setKind("delivery");
    const depot = (depots.find((d) => readyIn(d.id, "delivery").length) ?? depots[0])?.id ?? "";
    setDepotId(depot);
    setChosen(new Set(readyIn(depot, "delivery").map((o) => o.id)));
    setCargo(null);
    setError(null);
    v.clear();
    setRound((n) => n + 1);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const phone = String(f.get("driverPhone") ?? "").trim();
    setError(null);
    const body = v.check(createTourBody, {
      date: String(f.get("date") ?? ""), depotId, vehicle: String(f.get("vehicle") ?? ""), ...(cargo && { cargo: cargoBody(cargo) }), driverName: String(f.get("driverName") ?? ""), ...(phone && { driverPhone: phone }), orderIds: [...chosen],
    }, e.currentTarget);
    if (!body) return;
    setPending(true);
    const r = await api<Tour>("/api/logistics/tours", { method: "POST", body });
    setPending(false);
    if (!r.ok) { v.fromServer(r.data); return setError(t("tours.form.error")); }
    dialog.current?.close();
    go(`/app/logistique/tournees/${r.data.id}`);
  }

  return (
    <>
      <Button onClick={() => ifOnline(open)}><Plus aria-hidden="true" />{t("tours.new")}</Button>
      <dialog ref={dialog} aria-labelledby="new-tour-title" className="m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-auto sm:max-w-lg sm:rounded-lg sm:border sm:border-border">
        <form key={round} onSubmit={submit} noValidate className="grid gap-4 p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="new-tour-title" className="text-xl font-semibold">{t("tours.form.title")}</h2>
            <Button type="button" variant="ghost" size="icon" aria-label={t("tours.form.close")} onClick={() => dialog.current?.close()}><X /></Button>
          </div>
          <fieldset className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
            <legend className="sr-only">{t("tours.form.kind")}</legend>
            {ORDER_KINDS.map((k) => (
              <label key={k} className={cn("flex min-h-11 cursor-pointer items-center justify-center rounded-sm px-3 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", kind === k ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground")}>
                <input type="radio" name="tour-kind" value={k} checked={kind === k} onChange={() => {
                  setKind(k);
                  const depot = (depots.find((d) => readyIn(d.id, k).length) ?? depots[0])?.id ?? "";
                  setDepotId(depot);
                  setChosen(new Set(readyIn(depot, k).map((o) => o.id)));
                }} className="sr-only" />
                {t(`tours.form.kinds.${k}`)}
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid content-start gap-1.5 text-sm font-medium">{t("tours.form.date")}<input type="date" name="date" aria-required="true" aria-invalid={v.has("date") || undefined} aria-describedby="tour-date-error" min={today} defaultValue={today} className={inputClass} /><FieldError id="tour-date-error" message={v.error("date")} /></label>
            <label className="grid gap-1.5 text-sm font-medium">{t("tours.form.depot")}
              <select value={depotId} onChange={(e) => { setDepotId(e.target.value); setChosen(new Set(readyIn(e.target.value).map((o) => o.id))); }} className={inputClass}>
                {depots.map((d) => <option key={d.id} value={d.id}>{t(kind === "return" ? "tours.form.depotReturns" : "tours.form.depotOption", { name: d.name, count: readyIn(d.id).length })}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-1.5 text-sm font-medium">{t("tours.form.vehicle")}<input name="vehicle" aria-required="true" maxLength={60} aria-invalid={v.has("vehicle") || undefined} aria-describedby="vehicle-hint vehicle-error" className={inputClass} /><span id="vehicle-hint" className="font-normal text-muted-foreground">{t("tours.form.vehicleHint")}</span><FieldError id="vehicle-error" message={v.error("vehicle")} /></label>
          <CargoField id="tour-cargo" value={cargo} onChange={setCargo} ai={ai} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid content-start gap-1.5 text-sm font-medium">{t("tours.form.driver")}<input name="driverName" aria-required="true" maxLength={80} autoComplete="off" aria-invalid={v.has("driverName") || undefined} aria-describedby="driver-error" className={inputClass} /><FieldError id="driver-error" message={v.error("driverName")} /></label>
            <PhoneField id="tour-phone" name="driverPhone" label={t("tours.form.phone")} error={v.error("driverPhone", t("inputs.phoneError"))} />
          </div>
          <fieldset className="grid min-w-0 gap-2">
            <legend className="mb-1.5 text-sm font-medium">{t("tours.form.orders")}</legend>
            <FieldError id="tour-orders-error" message={v.error("orderIds")} />
            {here.length === 0 ? <p className="text-sm text-muted-foreground">{t(kind === "return" ? "tours.form.noReturns" : "tours.form.noOrders")}</p> : here.map((o) => (
              <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-input bg-card px-3 has-[:checked]:border-primary">
                <input type="checkbox" checked={chosen.has(o.id)} onChange={() => setChosen((s) => { const n = new Set(s); if (n.has(o.id)) n.delete(o.id); else n.add(o.id); return n; })} className="size-5 accent-[var(--color-primary)]" />
                <span className="min-w-0 flex-1 truncate">{o.site.name}</span>
                <span className="font-mono text-sm tracking-wider text-muted-foreground">{o.number}</span>
              </label>
            ))}
          </fieldset>
          <LoadEstimate input={estimate} />
          {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("tours.form.cancel")}</Button>
            <Button type="submit" disabled={pending}>{t("tours.form.create")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/**
 * One run: the live 3D map with the depot, the stops along the roads and the driver's truck (refreshed every 5 s while
 * the run is on), the arrival estimates, the driver link, the cost, and starting or finishing the run.
 */
export function TourView({ tour: initial, load, ai = false }: { tour: Tour; load: LoadInput; ai?: boolean }) {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const ifOnline = useOnlineOnly();
  const [tour, setTour] = React.useState(initial);
  const [noMap, setNoMap] = React.useState(false);
  const [path, setPath] = React.useState<TourPath | null>(null);
  const [follow, setFollow] = React.useState(initial.status === "started");
  const [link, setLink] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [cost, setCost] = React.useState(initial.costCents === null ? "" : String(initial.costCents / 100).replace(".", ","));
  const costCheck = useChecks();
  const [cargo, setCargo] = React.useState<CargoValue | null>(initial.cargo);
  const [changingVan, setChangingVan] = React.useState(false);

  // While the run is on: the truck every 5 s (it glides over those 5 s), the way along the roads every 30 s.
  React.useEffect(() => {
    let ticks = 0;
    const loadPath = async () => { const r = await api<TourPath>(`/api/logistics/tours/${tour.id}/path`); if (r.ok) setPath(r.data); };
    queueMicrotask(() => void loadPath());
    if (tour.status !== "started") return;
    const id = window.setInterval(async () => {
      if (document.hidden || !navigator.onLine) return;
      const r = await api<Tour>(`/api/logistics/tours/${tour.id}`);
      if (r.ok) setTour(r.data);
      if (++ticks % 6 === 0) void loadPath();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [tour.id, tour.status]);

  async function patch(body: Record<string, unknown>, ok?: string) {
    setBusy(true);
    const r = await api<Tour>(`/api/logistics/tours/${tour.id}`, { method: "PATCH", body });
    setBusy(false);
    if (!r.ok) { toast({ tone: "error", text: t("tours.detail.error") }); return false; }
    setTour(r.data);
    if (ok) toast({ text: ok });
    router.refresh();
    return true;
  }

  async function makeLink() {
    const r = await api<{ path: string }>(`/api/logistics/tours/${tour.id}/link`, { method: "POST" });
    if (!r.ok) return toast({ tone: "error", text: t("tours.detail.error") });
    setLink(`${window.location.origin}${r.data.path}`);
  }

  async function copy() {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); toast({ text: t("tours.detail.copied") }); } catch { /* the link stays visible to copy by hand */ }
  }

  function move(i: number, by: -1 | 1) {
    const ids = tour.stops.map((s) => s.orderId);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    void patch({ orderIds: ids });
  }

  const planned = tour.status === "planned";
  const done = (s: Tour["stops"][number]) => Boolean(s.arrivedAt) || s.status === "delivered" || s.status === "delivered_issues";
  const pinned = tour.stops.flatMap((s, i) => (s.site.location ? [{ ...s.site.location, label: String(i + 1), done: done(s) }] : []));
  const ago = tour.position ? timeFmt.format(new Date(tour.position.at)) : null;
  const next = tour.stops.find((s) => !done(s));

  return (
    <div className="grid max-w-6xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique/tournees"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("tours.detail.back")}</LLink></Button>
      <header className="grid gap-3">
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("driver.title", { date: shortDay(tour.date) })}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <TourBadge status={tour.status} label={t(`tours.status.${tour.status}`)} />
          {tour.kind === "return" && <span className="text-sm font-semibold">{t("tours.form.kinds.return")}</span>}
          <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Truck className="size-4" aria-hidden="true" />{t("tours.detail.driver", { name: tour.driverName, vehicle: tour.vehicle })}</span>
          <span className="tabular-nums text-muted-foreground">· {t("tours.detail.distance", { km: tour.distanceKm })}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {planned && <Button disabled={busy} onClick={() => ifOnline(() => patch({ action: "start" }, t("tours.detail.started")))}><Play aria-hidden="true" />{t("tours.detail.start")}</Button>}
          {planned && tour.stops.length > 1 && <Button variant="outline" disabled={busy} onClick={() => ifOnline(() => patch({ action: "optimize" }))}><Route aria-hidden="true" />{t("tours.detail.optimize")}</Button>}
          {tour.status === "started" && <Button variant="outline" disabled={busy} onClick={() => ifOnline(() => patch({ action: "finish" }, t("tours.detail.finished")))}><Flag aria-hidden="true" />{t("tours.detail.finish")}</Button>}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="grid gap-3">
          {online && !noMap && (pinned.length > 0 || tour.depot.location) && (
            <div className="relative h-[60dvh] min-h-80 overflow-hidden rounded-lg border border-border">
              <MapBoundary onError={() => setNoMap(true)}>
              <LiveMap
                depot={tour.depot.location} stops={pinned} label={t("tours.detail.mapLabel")} onUnavailable={() => setNoMap(true)}
                truck={tour.status === "started" && tour.position ? { lat: tour.position.lat, lng: tour.position.lng, heading: tour.position.heading } : null}
                path={path?.full?.coordinates ?? null} remaining={path?.remaining?.coordinates ?? null}
                follow={follow && tour.status === "started"} mode="overview" moveMs={POLL_MS}
              />
              </MapBoundary>
              {tour.status === "started" && (
                <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
                  <p className="pointer-events-auto flex items-center gap-2 rounded-pill border border-border bg-card px-3 py-1.5 text-sm font-medium shadow-lg">
                    <Radio className="size-4 text-pop-strong motion-safe:animate-pulse" aria-hidden="true" />{t("tours.detail.live")}
                    {tour.position?.speed != null && <span className="tabular-nums text-muted-foreground">· {t("tours.detail.speed", { kmh: Math.round(tour.position.speed * 3.6) })}</span>}
                    {next?.eta && <span className="text-muted-foreground max-sm:hidden">· {t("tours.detail.nextEta", { name: next.site.name, time: timeFmt.format(new Date(next.eta)) })}</span>}
                  </p>
                  {tour.position && (
                    <Button size="sm" variant="outline" className="pointer-events-auto bg-card shadow-lg" aria-pressed={follow} onClick={() => setFollow((f) => !f)}>
                      {follow ? <MapIcon aria-hidden="true" /> : <Crosshair aria-hidden="true" />}{follow ? t("tours.detail.unfollow") : t("tours.detail.follow")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
          <p className="text-sm text-muted-foreground" aria-live="polite">{ago ? t("tours.detail.position", { time: ago }) : t("tours.detail.noPosition")}</p>

          <section aria-labelledby="stops-title" className="grid gap-2">
            <h2 id="stops-title" className="text-lg font-semibold">{t("tours.detail.stopsTitle")}</h2>
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><span className="grid size-6 place-items-center rounded-pill bg-foreground text-xs font-bold text-background">D</span>{t("tours.detail.from", { name: tour.depot.name })}</p>
            <ol className="grid gap-2">
              {tour.stops.map((s, i) => (
                <li key={s.orderId} className="flex items-start gap-3 rounded-lg border border-border bg-card p-3">
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-pill text-sm font-bold", done(s) ? "bg-success text-background" : "bg-primary text-primary-foreground")}>{i + 1}</span>
                  <div className="grid min-w-0 flex-1 gap-1">
                    <LLink href={`/app/logistique/commandes/${s.orderId}`} className="truncate font-semibold underline-offset-4 hover:underline">{s.site.name}</LLink>
                    <p className="text-sm text-muted-foreground">
                      <span className="font-mono tracking-wider">{s.number}</span>
                      {(s.site.address || s.site.city) && ` · ${[s.site.address, s.site.city].filter(Boolean).join(", ")}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <OrderBadge status={s.status} label={t(`orders.status.${s.status}`)} />
                      {s.arrivedAt ? <span>{t("tours.detail.arrived", { time: timeFmt.format(new Date(s.arrivedAt)) })}</span> : s.eta && <span className="tabular-nums">{t("tours.detail.eta", { time: timeFmt.format(new Date(s.eta)) })}</span>}
                    </div>
                    {!s.site.location && <p className="flex items-center gap-1 text-sm text-warning"><MapPin className="size-4" aria-hidden="true" />{t("tours.detail.unpinned")}</p>}
                  </div>
                  {planned && (
                    <div className="flex shrink-0 flex-col">
                      <Button variant="ghost" size="icon" disabled={i === 0 || busy} aria-label={t("tours.detail.up", { number: s.number })} onClick={() => ifOnline(() => move(i, -1))}><ArrowUp /></Button>
                      <Button variant="ghost" size="icon" disabled={i === tour.stops.length - 1 || busy} aria-label={t("tours.detail.down", { number: s.number })} onClick={() => ifOnline(() => move(i, 1))}><ArrowDown /></Button>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="load-title" className="grid gap-3">
            <h2 id="load-title" className="flex items-center gap-2 text-lg font-semibold"><Boxes className="size-5" aria-hidden="true" />{t("load.title")}</h2>
            {load.cargo && !changingVan ? (
              <>
                <LoadPlanView input={{ ...load, cargo: load.cargo }} stops={tour.stops.map((s) => ({ seq: s.seq, name: s.site.name }))} />
                {planned && <Button variant="outline" className="justify-self-start" onClick={() => setChangingVan(true)}><Truck aria-hidden="true" />{t("load.changeVan")}</Button>}
              </>
            ) : planned ? (
              <form noValidate onSubmit={(e) => {
                e.preventDefault();
                const body = cargo && costCheck.check(updateTourBody, { cargo: cargoBody(cargo) }, e.currentTarget);
                if (body) ifOnline(() => void patch(body, t("tours.detail.saved")).then((done) => done && setChangingVan(false)));
              }} className="grid gap-3 rounded-lg border border-border bg-card p-4">
                {!load.cargo && <p className="text-sm text-muted-foreground">{t("load.noCargo")}</p>}
                <CargoField id="tour-van" value={cargo} onChange={setCargo} ai={ai} />
                <LoadEstimate input={{ ...load, cargo }} />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy || !cargo}>{t("load.saveVan")}</Button>
                  {load.cargo && <Button type="button" variant="ghost" onClick={() => { setCargo(tour.cargo); setChangingVan(false); }}>{t("tours.form.cancel")}</Button>}
                </div>
              </form>
            ) : (
              <p className="rounded-lg border border-dashed border-input bg-card p-4 text-muted-foreground">{t("load.noCargoLate")}</p>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-4">
          <Card className="grid gap-3 p-4">
            <h2 className="flex items-center gap-2 text-base font-semibold"><Link2 className="size-5" aria-hidden="true" />{t("tours.detail.driverLink")}</h2>
            <p className="text-sm text-muted-foreground">{t("tours.detail.linkHint")}</p>
            {link ? (
              <>
                <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label={t("tours.detail.driverLink")} className={cn(inputClass, "font-mono text-sm")} />
                <Button onClick={copy}><Copy aria-hidden="true" />{t("tours.detail.copy")}</Button>
              </>
            ) : (
              <Button variant="outline" disabled={tour.status === "done"} onClick={() => ifOnline(() => void makeLink())}><Link2 aria-hidden="true" />{t("tours.detail.newLink")}</Button>
            )}
          </Card>
          <Card className="grid gap-3 p-4">
            <form noValidate onSubmit={(e) => {
              e.preventDefault();
              const body = costCheck.check(updateTourBody, { costCents: toCents(cost) }, e.currentTarget);
              if (body) ifOnline(() => void patch(body, t("tours.detail.saved")));
            }} className="grid gap-2">
              <MoneyField id="tour-cost" label={t("tours.detail.cost")} value={cost} onChange={setCost} hint={t("tours.detail.costHint")} error={costCheck.error("costCents", t("inputs.moneyError"))} />
              <Button type="submit" variant="outline" disabled={busy} className="justify-self-start">{t("tours.detail.saveCost")}</Button>
            </form>
          </Card>
        </aside>
      </div>
    </div>
  );
}
