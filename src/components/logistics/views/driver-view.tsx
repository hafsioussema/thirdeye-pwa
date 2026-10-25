"use client";

import { CircleCheck, LoaderCircle, MapPin, Navigation, PackageCheck, Play, Radio } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import type { DriverTour } from "@/lib/logistics/delivery-schemas";
import { cn } from "@/lib/utils";
import { OrderBadge } from "../badges";
import { useLinkToken } from "../public-shell";
import { useOnline } from "../use-offline";
import { shortDay } from "./orders-views";

const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const SEND_EVERY_MS = 30_000;
const cacheKey = (token: string) => `driver.tour.${token}`;

/** Directions to a stop in the phone's own maps app. */
const directions = (s: DriverTour["stops"][number]["site"]) =>
  s.location ? `https://www.google.com/maps/dir/?api=1&destination=${s.location.lat},${s.location.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([s.name, s.address, s.city].filter(Boolean).join(", "))}`;

/**
 * Lot 2: the driver's page, from a link without an account. The run's stops in driving order, directions to each, "I have
 * arrived", the reception of each delivery, and starting the run. While the run is on and this page is open, the phone's
 * position goes to the brand every 30 s and the screen stays on.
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
  const [sharing, setSharing] = React.useState<"off" | "on" | "denied">("off");
  const last = React.useRef<GeolocationPosition | null>(null);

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

  // Position sharing while the run is on: watch the GPS, send the latest fix every 30 s, keep the screen on.
  const started = tour?.status === "started";
  React.useEffect(() => {
    if (!started || !token || !("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      (p) => { last.current = p; setSharing("on"); },
      (e) => setSharing(e.code === e.PERMISSION_DENIED ? "denied" : "off"),
      { enableHighAccuracy: true, maximumAge: 15_000 },
    );
    const send = () => {
      const p = last.current;
      if (!p || !navigator.onLine || document.hidden) return;
      void api(`/api/logistics/driver/${token}/position`, { method: "POST", body: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) } });
    };
    const first = window.setTimeout(send, 3000);
    const timer = window.setInterval(send, SEND_EVERY_MS);
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => {
      try { lock = await (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null; } catch { /* the screen may sleep */ }
    };
    const onVisible = () => { if (!document.hidden) { void wake(); send(); } };
    void wake();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      navigator.geolocation.clearWatch(watch);
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, [started, token]);

  async function post(path: string, ok?: string) {
    if (!token) return;
    setBusy(true);
    const r = await api<DriverTour>(`/api/logistics/driver/${token}${path}`, { method: "POST" });
    setBusy(false);
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    keep(r.data);
    if (ok) toast({ text: ok });
  }

  if (token && state === "loading") return <p className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("loading")}</p>;
  if (!token || state !== "ready" || !tour) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{state === "expired" ? t("expired") : t("invalid")}</p>;

  const delivered = (s: DriverTour["stops"][number]) => s.status === "delivered" || s.status === "delivered_issues";
  return (
    <>
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold leading-tight">{t("title", { date: shortDay(tour.date) })}</h1>
        <p className="text-muted-foreground">{t("subtitle", { vehicle: tour.vehicle, stops: tt("stops", { count: tour.stops.length }) })}</p>
        <p className="text-sm text-muted-foreground">{t("from", { name: tour.depot.name })}</p>
      </header>

      {tour.status === "planned" && (
        <Card className="grid gap-3 p-4">
          <p className="text-sm text-muted-foreground">{t("startHint")}</p>
          <Button size="lg" disabled={busy || !online} onClick={() => void post("/start", t("started"))}><Play aria-hidden="true" />{t("start")}</Button>
        </Card>
      )}
      {started && (
        <p role="status" className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm font-medium", sharing === "on" ? "border-success/30 bg-success-soft text-success" : "border-warning/30 bg-warning-soft text-warning")}>
          <Radio className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{sharing === "on" ? t("sharing") : sharing === "denied" ? t("locationDenied") : t("paused")}<span className="block font-normal">{t("keepOpen")}</span></span>
        </p>
      )}
      {tour.status === "done" && <p className="flex items-center gap-2 font-semibold text-success"><CircleCheck className="size-5" aria-hidden="true" />{t("done")}</p>}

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
                  {started && !s.arrivedAt && <Button variant="outline" disabled={busy || !online} onClick={() => void post(`/stops/${s.orderId}/arrive`)}><MapPin aria-hidden="true" />{t("arrived")}</Button>}
                  {s.receptionPath && <Button asChild><a href={s.receptionPath}><PackageCheck aria-hidden="true" />{t("receive")}</a></Button>}
                </div>
              )}
            </Card>
          </li>
        ))}
      </ol>
    </>
  );
}
