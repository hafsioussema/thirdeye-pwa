"use client";

import { Boxes, CircleCheck, List, LoaderCircle, MapPin, Navigation, PackageCheck, Play, Radio, Smartphone } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import type { DriverPath, DriverTour, LoadInput } from "@/lib/logistics/delivery-schemas";
import { haversineKm, type LatLng } from "@/lib/logistics/route-plan";
import { cn } from "@/lib/utils";
import { OrderBadge } from "../badges";
import { LoadPlanView } from "../load/load-view";
import { MapBoundary } from "../map/map-boundary";
import { useLinkToken } from "../public-shell";
import { distanceText, instruction, sentence } from "../road-instructions";
import { useOnline } from "../use-offline";
import { useWakeLock } from "../use-wake-lock";
import { shortDay } from "./orders-views";

const LiveMap = dynamic(() => import("../map/live-map"), { ssr: false, loading: () => <div className="absolute inset-0 animate-pulse bg-muted" /> });
const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const cacheKey = (token: string) => `driver.tour.${token}`;
const queueKey = (token: string) => `driver.queue.${token}`;
const loadKey = (token: string) => `driver.load.${token}`;
/** "Démarrer" and "Je suis arrivé" made without network: kept on the phone, sent in order when it is back. */
type DriverAction = { path: string; at: string };
const readQueue = (token: string): DriverAction[] => { try { return JSON.parse(localStorage.getItem(queueKey(token)) ?? "[]"); } catch { return []; } };
const writeQueue = (token: string, q: DriverAction[]) => { try { localStorage.setItem(queueKey(token), JSON.stringify(q)); } catch { /* not kept */ } };
const SEND_MOVING_MS = 5_000;
const SEND_STILL_MS = 30_000;
const REROUTE_M = 60;
const REROUTE_MS = 60_000;
const PASSED_M = 25;
const NEAR_STOP_M = 150;

type Fix = LatLng & { heading: number | null; speed: number | null; accuracy: number };
const metres = (a: LatLng, b: LatLng) => haversineKm(a, b) * 1000;
/** Distance from a point to the drawn way (to its points: dense enough along roads). */
const offRoute = (p: LatLng, coords: [number, number][]) => coords.reduce((m, [lng, lat]) => Math.min(m, metres(p, { lat, lng })), Infinity);
const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(Math.round(m / 100) / 10).toLocaleString("fr-FR")} km`);

/** Directions to a stop in the phone's own maps app (fallback when the drive view is not available). */
const directions = (s: DriverTour["stops"][number]["site"]) =>
  s.location ? `https://www.google.com/maps/dir/?api=1&destination=${s.location.lat},${s.location.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([s.name, s.address, s.city].filter(Boolean).join(", "))}`;

/**
 * Lot 2: the driver's page, from a link without an account. Once the run is started, the drive view: the driver's own
 * 3D truck on a tilted map that turns with them, the way along the roads to the next stop and the next turn in large
 * type, so they never need to leave the app (leaving it would stop the position). The list of stops is one tap away.
 * The position goes to the brand every 5 s while moving (30 s when still) and the screen stays on.
 */
export function DriverApp() {
  const t = useTranslations("App.logistics.driver");
  const to = useTranslations("App.logistics.orders");
  const tt = useTranslations("App.logistics.tours");
  const toast = useToast();
  const token = useLinkToken();
  const online = useOnline();
  const [tour, setTour] = React.useState<DriverTour | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "invalid" | "expired">("loading");
  const [busy, setBusy] = React.useState(false);
  const [mode, setMode] = React.useState<"drive" | "stops" | "load">("drive");
  const [load, setLoad] = React.useState<LoadInput | null>(null);
  const [gps, setGps] = React.useState<"waiting" | "on" | "denied">("waiting");
  const [fix, setFix] = React.useState<Fix | null>(null);
  const [path, setPath] = React.useState<(DriverPath & { from: LatLng; at: number }) | null>(null);
  const [step, setStep] = React.useState(1); // the next manoeuvre (0 is "depart")
  const pathRef = React.useRef(path);
  React.useEffect(() => { pathRef.current = path; }, [path]);

  const started = tour?.status === "started";
  const wake = useWakeLock(started);
  // Fetch the 3D map's code now, while the network is there: the drive view must open even offline later.
  React.useEffect(() => { void import("../map/live-map").catch(() => {}); }, []);

  const keep = React.useCallback((next: DriverTour) => {
    setTour(next);
    setState("ready");
    try { if (token) localStorage.setItem(cacheKey(token), JSON.stringify(next)); } catch { /* not kept */ }
  }, [token]);

  React.useEffect(() => {
    if (!token) return; // shown as invalid below
    void api<DriverTour>(`/api/logistics/driver/${token}`).then((r) => {
      if (r.ok) return keep(r.data);
      if (r.network) {
        try {
          const cached = JSON.parse(localStorage.getItem(cacheKey(token)) ?? "null") as DriverTour | null;
          if (cached) return keep(cached);
        } catch { /* none */ }
      }
      setState(r.status === 410 ? "expired" : "invalid");
    });
  }, [keep, token]);

  // The GPS while the run is on. Each fix moves the truck on screen and moves past the manoeuvres already done.
  React.useEffect(() => {
    if (!started || !("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const f: Fix = { lat: p.coords.latitude, lng: p.coords.longitude, heading: Number.isFinite(p.coords.heading) ? p.coords.heading : null, speed: Number.isFinite(p.coords.speed) ? p.coords.speed : null, accuracy: Math.round(p.coords.accuracy) };
        setGps("on");
        setFix(f);
        const steps = pathRef.current?.road?.steps ?? [];
        setStep((i) => { let n = i; while (n < steps.length - 1 && metres(f, steps[n].location) < PASSED_M) n++; return n; });
      },
      (e) => setGps(e.code === e.PERMISSION_DENIED ? "denied" : "waiting"),
      { enableHighAccuracy: true, maximumAge: 2_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [started]);

  // Sending: every 5 s while moving (faster than 1 m/s, or 10 m since the last one), every 30 s when still.
  const fixRef = React.useRef(fix);
  React.useEffect(() => { fixRef.current = fix; }, [fix]);
  React.useEffect(() => {
    if (!started || !token) return;
    let sent: { at: number; where: LatLng } | null = null;
    const tick = () => {
      const f = fixRef.current;
      if (!f || !navigator.onLine || document.hidden) return;
      const moving = (f.speed ?? 0) > 1 || !sent || metres(sent.where, f) > 10;
      if (sent && !moving && Date.now() - sent.at < SEND_STILL_MS) return;
      sent = { at: Date.now(), where: f };
      void api(`/api/logistics/driver/${token}/position`, {
        method: "POST",
        body: { lat: f.lat, lng: f.lng, accuracy: f.accuracy, ...(f.heading !== null && { heading: f.heading }), ...(f.speed !== null && { speed: f.speed }) },
      });
    };
    const timer = window.setInterval(tick, SEND_MOVING_MS);
    return () => window.clearInterval(timer);
  }, [started, token]);

  // The way to the next stop: asked again when the driver leaves it (60 m), every minute, or when a stop is done.
  const nextId = tour?.stops.find((s) => !(s.arrivedAt || s.status === "delivered" || s.status === "delivered_issues"))?.orderId ?? null;
  React.useEffect(() => {
    if (!started || !token || !fix || !online) return;
    const p = pathRef.current;
    const stale = !p || p.stop?.orderId !== nextId || Date.now() - p.at > REROUTE_MS || (p.road && offRoute(fix, p.road.coordinates) > REROUTE_M);
    if (!stale) return;
    const from = { lat: fix.lat, lng: fix.lng };
    pathRef.current = { road: p?.road ?? null, stop: p?.stop ?? null, from, at: Date.now() }; // one request at a time
    void api<DriverPath>(`/api/logistics/driver/${token}/path?lat=${from.lat}&lng=${from.lng}`).then((r) => {
      if (!r.ok) return;
      setPath({ ...r.data, from, at: Date.now() });
      setStep(1);
    });
  }, [fix, nextId, online, started, token]);

  const isReturn = tour?.kind === "return";
  // On a return run the driver's step at a stop is "the pieces are in the van".
  const stopPath = (orderId: string) => `/stops/${orderId}/${isReturn ? "loaded" : "arrive"}`;

  async function post(path: string, ok?: string) {
    if (!token || !tour) return;
    setBusy(true);
    const r = await api<DriverTour>(`/api/logistics/driver/${token}${path}`, { method: "POST" });
    setBusy(false);
    if (r.network) {
      // No network: shown at once on this phone, sent (once) when it is back.
      writeQueue(token, [...readQueue(token), { path, at: new Date().toISOString() }]);
      const now = new Date().toISOString();
      keep(path === "/start" ? { ...tour, status: "started", stops: tour.stops.map((s) => (s.status === "ready" && !isReturn ? { ...s, status: "in_transit" } : s)) } : { ...tour, stops: tour.stops.map((s) => (path.includes(s.orderId) ? { ...s, arrivedAt: s.arrivedAt ?? now } : s)) });
      return toast({ text: t("queued") });
    }
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    keep(r.data);
    if (ok) toast({ text: ok });
  }

  // Back online (or opened with something waiting): send what waited, in order; an already started run counts as done.
  React.useEffect(() => {
    if (!token) return;
    const flush = async () => {
      const waiting = readQueue(token);
      if (!waiting.length || !navigator.onLine) return;
      let last: DriverTour | null = null;
      for (const a of waiting) {
        const r = await api<DriverTour>(`/api/logistics/driver/${token}${a.path}`, { method: "POST" });
        if (r.network) return;
        if (r.ok) last = r.data;
        writeQueue(token, readQueue(token).filter((x) => x.at !== a.at));
      }
      const fresh = last ?? (await api<DriverTour>(`/api/logistics/driver/${token}`)).data;
      if (fresh) keep(fresh);
    };
    queueMicrotask(() => void flush());
    const back = () => void flush();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [keep, token]);

  if (token && state === "loading") return <p className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("loading")}</p>;
  if (!token || state !== "ready" || !tour) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{state === "expired" ? t("expired") : t("invalid")}</p>;

  const delivered = (s: DriverTour["stops"][number]) => s.status === "delivered" || s.status === "delivered_issues";
  const next = tour.stops.find((s) => s.orderId === nextId) ?? null;
  // Offline the map shows the areas already seen (tiles kept by the service worker).
  const view = mode === "load" ? "load" : started ? mode : "stops";
  const modes = started ? (["drive", "stops", "load"] as const) : (["stops", "load"] as const);
  const openLoad = async () => {
    setMode("load");
    if (load) return;
    const r = await api<LoadInput>(`/api/logistics/driver/${token}/load`);
    if (r.ok) {
      setLoad(r.data);
      try { localStorage.setItem(loadKey(token), JSON.stringify(r.data)); } catch { /* not kept */ }
    } else {
      try { setLoad(JSON.parse(localStorage.getItem(loadKey(token)) ?? "null")); } catch { /* nothing kept */ }
    }
  };
  const road = path?.road ?? null;
  const manoeuvre = road?.steps[step];
  const toNext = fix && manoeuvre ? metres(fix, manoeuvre.location) : null;
  const toStop = fix && next?.site.location ? metres(fix, next.site.location) : null;
  const near = toStop !== null && toStop < NEAR_STOP_M;
  const eta = road ? new Date((path?.at ?? 0) + road.durationS * 1000) : null;

  return (
    <>
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold leading-tight">{t("title", { date: shortDay(tour.date) })}</h1>
        <p className="text-muted-foreground">{t("subtitle", { vehicle: tour.vehicle, stops: tt("stops", { count: tour.stops.length }) })}</p>
        {isReturn && <p className="text-sm font-medium">{t("returnRun", { depot: tour.depot.name })}</p>}
      </header>

      {tour.status === "planned" && (
        <Card className="grid gap-3 p-4">
          <p className="text-sm text-muted-foreground">{t("startHint")}</p>
          <Button size="lg" disabled={busy} onClick={() => { wake.request(); void post("/start", t("started")); }}><Play aria-hidden="true" />{t("start")}</Button>
        </Card>
      )}
      {tour.status === "done" && <p className="flex items-center gap-2 font-semibold text-success"><CircleCheck className="size-5" aria-hidden="true" />{t("done")}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <fieldset className={cn("grid min-w-0 gap-1 rounded-md bg-muted p-1", modes.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
          <legend className="sr-only">{t("modeLabel")}</legend>
          {modes.map((m) => (
            <label key={m} className={cn("flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2 text-sm font-semibold sm:px-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", view === m ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground")}>
              <input type="radio" name="driver-mode" value={m} checked={view === m} onChange={() => (m === "load" ? void openLoad() : setMode(m))} className="sr-only" />
              {m === "drive" ? <Navigation className="size-4" aria-hidden="true" /> : m === "stops" ? <List className="size-4" aria-hidden="true" /> : <Boxes className="size-4" aria-hidden="true" />}
              {m === "drive" ? t("modeDrive") : m === "stops" ? t("modeStops") : t("modeLoad")}
            </label>
          ))}
        </fieldset>
        {started && (
          <p className={cn("flex items-center gap-1.5 text-sm font-medium", gps === "on" ? "text-success" : "text-warning")}>
            <Radio className="size-4" aria-hidden="true" />{gps === "on" ? t("sharing") : gps === "denied" ? t("locationDenied") : t("waitingGps")}
          </p>
        )}
      </div>

      {view === "drive" && started && (
        <div className="relative -mx-4 h-[calc(100dvh-15rem)] min-h-[26rem] overflow-hidden border-y border-border sm:mx-0 sm:rounded-lg sm:border">
          <MapBoundary onError={() => setMode("stops")}>
            <LiveMap
              mode="drive" follow moveMs={1000} label={t("mapLabel")} onUnavailable={() => setMode("stops")}
              truck={fix ? { lat: fix.lat, lng: fix.lng, heading: fix.heading } : null}
              depot={null} stops={next?.site.location ? [{ ...next.site.location, label: String(tour.stops.indexOf(next) + 1), done: false }] : []}
              path={null} remaining={road?.coordinates ?? null}
            />
          </MapBoundary>
          {/* The next turn, large: readable at a glance in a cab. */}
          <div className="pointer-events-none absolute inset-x-2 top-2">
            {!next ? (
              <p className="rounded-lg bg-card p-3 text-lg font-semibold shadow-lg">{isReturn ? t("allLoaded", { depot: tour.depot.name }) : t("allDone")}</p>
            ) : !fix ? (
              <p className="flex items-center gap-2 rounded-lg bg-card p-3 font-medium shadow-lg"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("waitingGps")}</p>
            ) : manoeuvre && toNext !== null ? (
              <p className="rounded-lg bg-primary p-3 text-xl font-bold leading-snug text-primary-foreground shadow-lg" aria-live="polite">
                {sentence(`${distanceText(t, toNext)}, ${instruction(t, manoeuvre)}`)}
              </p>
            ) : road && !road.byRoad ? (
              <p className="rounded-lg bg-card p-3 text-sm font-medium shadow-lg">{t("noRoute")}</p>
            ) : null}
          </div>
          {next && (
            <div className="absolute inset-x-2 bottom-2 grid gap-2 rounded-lg border border-border bg-card p-3 shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="grid min-w-0">
                  <span className="text-xs font-medium text-muted-foreground">{t("nextStop")}</span>
                  <span className="truncate font-semibold">{next.site.name}</span>
                  {road && eta && <span className="tabular-nums text-sm text-muted-foreground">{t("toStop", { distance: km(road.distanceM), time: timeFmt.format(eta) })}</span>}
                </div>
                {fix?.speed != null && <span className="shrink-0 tabular-nums text-sm font-semibold">{t("speed", { kmh: Math.round(fix.speed * 3.6) })}</span>}
              </div>
              {near && <p className="text-sm font-medium text-success">{t("near")}</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button variant={near ? "default" : "outline"} disabled={busy || Boolean(next.arrivedAt)} onClick={() => void post(stopPath(next.orderId))}>{isReturn ? <PackageCheck aria-hidden="true" /> : <MapPin aria-hidden="true" />}{t(isReturn ? "loaded" : "arrived")}</Button>
                {next.receptionPath && <Button variant={near ? "outline" : "default"} asChild><a href={next.receptionPath}><PackageCheck aria-hidden="true" />{t("receive")}</a></Button>}
              </div>
              <p className={cn("flex items-center gap-1.5 text-xs", wake.state === "on" ? "text-muted-foreground" : "text-warning")}>
                <Smartphone className="size-3.5" aria-hidden="true" />{wake.state === "on" ? t("screenOn") : t("screenOff")}
              </p>
            </div>
          )}
        </div>
      )}

      {view === "load" && (
        !load ? <p className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("loading")}</p>
          : load.cargo ? <LoadPlanView input={{ ...load, cargo: load.cargo }} stops={tour.stops.map((s) => ({ seq: s.seq, name: s.site.name }))} />
            : <p className="rounded-lg border border-dashed border-input bg-card p-4">{t("noVan")}</p>
      )}

      {view === "stops" && (
        <>
          {started && <p className="text-sm text-muted-foreground">{t("keepOpen")}</p>}
          <ol className="grid gap-3">
            {tour.stops.map((s, i) => (
              <li key={s.orderId}>
                <Card className={cn("grid gap-3 p-4", delivered(s) && "opacity-75")}>
                  <div className="flex items-start gap-3">
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-pill text-sm font-bold", delivered(s) ? "bg-success text-background" : "bg-primary text-primary-foreground")} aria-label={t("stop", { n: i + 1 })}>{i + 1}</span>
                    <div className="grid min-w-0 flex-1 gap-1">
                      <p className="font-semibold">{s.site.name}</p>
                      {(s.site.address || s.site.city) && <p className="flex items-start gap-1 text-sm text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{[s.site.address, s.site.city].filter(Boolean).join(", ")}</p>}
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <OrderBadge status={s.status} label={to(`status.${s.status}`)} />
                        <span className="font-mono tracking-wider text-muted-foreground">{s.number}</span>
                        {s.arrivedAt ? <span>{t("arrivedAt", { time: timeFmt.format(new Date(s.arrivedAt)) })}</span> : s.eta && <span className="tabular-nums">{t("eta", { time: timeFmt.format(new Date(s.eta)) })}</span>}
                      </div>
                    </div>
                  </div>
                  {!delivered(s) && (
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Button variant="outline" asChild><a href={directions(s.site)} target="_blank" rel="noopener noreferrer"><Navigation aria-hidden="true" />{t("directions")}</a></Button>
                      {started && !s.arrivedAt && <Button variant="outline" disabled={busy} onClick={() => void post(stopPath(s.orderId))}>{isReturn ? <PackageCheck aria-hidden="true" /> : <MapPin aria-hidden="true" />}{t(isReturn ? "loaded" : "arrived")}</Button>}
                      {s.receptionPath && <Button asChild><a href={s.receptionPath}><PackageCheck aria-hidden="true" />{t("receive")}</a></Button>}
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}
