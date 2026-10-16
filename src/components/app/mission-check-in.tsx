"use client";

import { CheckCircle2, FileText } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { MissionCard } from "./mission-card";

// Sample store position (Tunis). Replaced by the booked space's coordinates once missions exist in the backend.
const STORE = { lat: 36.8065, lng: 10.1815 };

function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
const dist = (m: number, locale: string) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", locale === "fr" ? "," : ".")} km` : `${m} m`);

type State = { kind: "idle" } | { kind: "locating" } | { kind: "denied" } | { kind: "unsupported" } | { kind: "done"; at: string; meters: number; accuracy: number };

/** Real check-in interaction: asks for the position on tap, shows distance and precision, confirms with the time. */
export function MissionCheckIn({ store, slot }: { store: string; slot: string }) {
  const t = useTranslations("App.missions");
  const locale = useLocale(); // "en" in the Project Manager area, "fr" elsewhere
  const [state, setState] = React.useState<State>({ kind: "idle" });

  function checkIn() {
    if (!("geolocation" in navigator)) return setState({ kind: "unsupported" });
    setState({ kind: "locating" });
    navigator.geolocation.getCurrentPosition(
      (p) => setState({
        kind: "done",
        at: new Date().toLocaleTimeString(locale === "fr" ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit" }),
        meters: metres({ lat: p.coords.latitude, lng: p.coords.longitude }, STORE),
        accuracy: Math.round(p.coords.accuracy),
      }),
      () => setState({ kind: "denied" }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  const done = state.kind === "done" ? state : null;
  const message = state.kind === "denied" ? t("denied") : state.kind === "unsupported" ? t("unsupported") : null;
  return (
    <div className="grid gap-4">
      <MissionCard
        headingLevel={2}
        eyebrow={t("today")}
        store={store}
        slot={slot}
        distance={done ? t("distance", { meters: dist(done.meters, locale) }) : state.kind === "locating" ? t("locate") : t("idle")}
        accuracy={done ? t("accuracy", { meters: done.accuracy }) : ""}
        action={t("checkin")}
        onAction={checkIn}
        disabled={state.kind === "locating" || Boolean(done)}
        status={
          <div role="status" aria-live="polite" className="grid gap-2">
            {done && <p className="flex items-center gap-2 font-semibold text-success"><CheckCircle2 className="size-5" aria-hidden="true" />{t("checkedIn", { time: done.at })}</p>}
            {message && <p role="alert" className="text-sm font-medium text-danger">{message}</p>}
          </div>
        }
      />
      {done && <Button variant="outline"><FileText />{t("report")}</Button>}
    </div>
  );
}
