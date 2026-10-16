"use client";

import { ArrowLeft, Navigation } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { MapStore } from "@/lib/teams/map";
import { MAX_ROUTE_STOPS, routeLink } from "@/lib/teams/visits";
import { formatKm } from "../format";

/**
 * "Plan my visits": the day's stores in the order that travels least (straight lines), with each leg, the total and
 * the road route in Google Maps. The map draws the same route with numbered stores (team-map-view.tsx).
 */
export function VisitPlan({ plan, dayName, from, onClose }: {
  plan: { stops: MapStore[]; legs: number[]; km: number };
  dayName: string;
  /** Where the route starts: the PM's position, the first store, or still asking the browser. */
  from: "you" | "first" | "locating";
  onClose: () => void;
}) {
  const t = useTranslations("App.teams.map");
  return (
    <section aria-labelledby="visits-title" className="grid content-start gap-3">
      <div className="flex items-start gap-2">
        <Button variant="ghost" size="icon" className="-ms-2 shrink-0" onClick={onClose} aria-label={t("cover.back")}><ArrowLeft /></Button>
        <div className="grid min-w-0 gap-0.5 pt-1">
          <h2 id="visits-title" className="font-semibold">{t("visits.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("visits.lead", { day: dayName, count: plan.stops.length })}</p>
        </div>
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground">{t(`visits.${from}`)}</p>
      <ol className="grid gap-2">
        {plan.stops.map((s, i) => (
          <li key={s.key} className="flex items-center gap-3 rounded-md border border-border bg-card p-2.5">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-pill bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
            <span className="grid min-w-0 flex-1">
              <span className="truncate font-semibold"><span className="sr-only">{t("visits.stop", { number: i + 1 })} </span>{s.name}</span>
              <span className="truncate text-sm text-muted-foreground">
                {i === 0 ? (from === "you" ? t("visits.fromYouLeg", { km: formatKm(plan.legs[0]) }) : t("visits.firstLeg")) : t("visits.leg", { km: formatKm(plan.legs[i]) })}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="font-medium">{t("visits.total", { km: formatKm(plan.km) })}</p>
      <Button asChild>
        <a href={routeLink(plan.stops)} target="_blank" rel="noopener noreferrer"><Navigation />{t("visits.open")}</a>
      </Button>
      {plan.stops.length > MAX_ROUTE_STOPS && <p className="text-sm text-muted-foreground">{t("visits.tooMany", { count: MAX_ROUTE_STOPS })}</p>}
    </section>
  );
}
