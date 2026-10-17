"use client";

import { ArrowLeft, Check, CircleDashed, Crosshair, Footprints, MapPin, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { MapStore } from "@/lib/teams/map";
import type { FloorSpot, TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { type Stand, standsOf } from "./store-floor";
import { ScanPanel } from "./scan-panel";
import { DirectionsLink, MemberRow, StoreCount } from "./store-list";

/**
 * The store plan's list: every stand of the store and who works on it that day, in the same order as on the plan.
 * It is the accessible equivalent of the plan (README 6.4); picking a stand here or on the plan highlights it in both.
 * "Place on the plan" (S4-7): the map shows a pin in its middle, the PM moves the map under it (drag, tap, arrow keys)
 * and confirms; every promoter on that stand then finds it there.
 */
export function StorePlanPanel({ store, live, dayName, stand, onStand, placing, onPlacing, aim, onReplace, onEnter, onClose }: {
  store: MapStore;
  live: boolean;
  dayName: string;
  stand: string | null;
  onStand: (key: string) => void;
  /** The stand being placed (its key), or null. */
  placing: string | null;
  onPlacing: (key: string | null) => void;
  /** Where the pin in the middle of the map is on the plan; null when it is outside the store. */
  aim: FloorSpot | null;
  onReplace: (member: TeamMember) => void;
  /** Walk in the store, at eye height (walk/store-walk.tsx). */
  onEnter: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("App.teams");
  const router = useRouter();
  const stands = React.useMemo(() => standsOf(store), [store]);
  const refs = React.useRef(new Map<string, HTMLLIElement>());
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const target = stands.find((s) => s.key === placing) ?? null;
  const name = (s: Pick<Stand, "place">) => s.place ?? t("map.plan.noPlace");

  // A stand tapped on the plan: bring its row into view inside the panel (never scroll the page away from the map).
  React.useEffect(() => {
    const item = stand ? refs.current.get(stand) : undefined;
    const box = item?.closest<HTMLElement>("[data-plan-scroll]");
    if (!item || !box || box.scrollHeight <= box.clientHeight) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: item.offsetTop - box.offsetTop - 8, behavior: smooth ? "smooth" : "auto" });
  }, [stand]);

  async function save(s: Pick<Stand, "id" | "place">, spot: FloorSpot | null) {
    setSaving(true);
    setError(null);
    const r = await api(`/api/teams/assignments/${s.id}/spot`, { method: "PATCH", body: { spot } });
    setSaving(false);
    if (r.ok) {
      startTransition(() => {
        setNotice(t(spot ? "map.plan.placed" : "map.plan.resetDone", { place: name(s) }));
        onPlacing(null);
        router.refresh();
      });
      return;
    }
    setError(r.network ? t("errors.network") : r.status === 404 || r.status === 409 ? t("map.plan.gone") : t("errors.generic"));
  }

  return (
    <section aria-labelledby="plan-title" className="grid content-start gap-3">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onClose} aria-label={t("map.plan.back")} className="-ms-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="grid min-w-0 flex-1 gap-1 pt-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="plan-title" className="truncate font-semibold">{t("map.plan.title", { store: store.name })}</h2>
            <StoreCount store={store} live={live} />
          </div>
          <p className="text-sm text-muted-foreground">{t("map.plan.lead", { day: dayName, count: stands.length })}</p>
        </div>
      </div>

      {!target && (
        <Button className="justify-self-start" onClick={onEnter}>
          <Footprints />{t("map.walk.enter")}<span className="sr-only">: {store.name}</span>
        </Button>
      )}

      <p aria-live="polite" className={cn("text-sm font-medium text-success", !notice && "sr-only")}>{notice}</p>
      {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}

      {target ? (
        // Placing a stand: the pin in the middle of the map is the new spot.
        <div className="grid gap-3 rounded-md border-2 border-primary bg-card p-3">
          <p className="font-semibold">{t("map.plan.placingTitle", { place: name(target) })}</p>
          <p className="text-sm text-muted-foreground">{t("map.plan.placingHint")}</p>
          <p aria-live="polite" className={cn("flex items-center gap-2 text-sm font-medium", aim ? "text-success" : "text-warning")}>
            <Crosshair className="size-4 shrink-0" aria-hidden="true" />
            {aim ? t("map.plan.aimInside") : t("map.plan.aimOutside")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!aim || saving} onClick={() => aim && save(target, aim)}>
              <Check />{saving ? t("map.cover.saving") : t("map.plan.confirm")}
            </Button>
            <Button size="sm" variant="outline" disabled={saving} onClick={() => { setError(null); onPlacing(null); }}>{t("map.plan.cancel")}</Button>
          </div>
        </div>
      ) : stands.length === 0 ? (
        <p className="rounded-md border border-dashed border-input p-4 text-sm text-muted-foreground">{t("map.plan.noStands")}</p>
      ) : (
        <ul className="grid gap-2">
          {stands.map((s) => {
            const picked = s.key === stand;
            return (
              <li
                key={s.key}
                ref={(el) => { if (el) refs.current.set(s.key, el); else refs.current.delete(s.key); }}
                className={cn("grid rounded-md border bg-card", picked ? "border-primary ring-1 ring-primary" : "border-border", !s.members.length && "border-dashed")}
              >
                <button
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onStand(s.key)}
                  className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <MapPin className={cn("size-4 shrink-0", s.members.length ? "text-pop-strong" : "text-muted-foreground")} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{name(s)}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{t(s.spot ? "map.plan.placedTag" : "map.plan.autoTag")}</span>
                </button>
                {s.members.length > 0 ? (
                  <ul className="divide-y divide-border border-t border-border px-3">
                    {s.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => onReplace(m)} />)}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 border-t border-dashed border-input px-3 py-2 text-sm text-muted-foreground">
                    <CircleDashed className="size-4 shrink-0" aria-hidden="true" />{t("map.plan.nobody")}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 border-t border-border px-3 py-2">
                  <Button size="sm" variant="outline" onClick={() => { setNotice(null); setError(null); onPlacing(s.key); }}>
                    <Crosshair />{t(s.spot ? "map.plan.move" : "map.plan.place")}<span className="sr-only">: {name(s)}</span>
                  </Button>
                  {s.spot && (
                    <Button size="sm" variant="ghost" disabled={saving} onClick={() => save(s, null)}>
                      <RotateCcw />{t("map.plan.reset")}<span className="sr-only">: {name(s)}</span>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!target && <p className="text-xs text-muted-foreground">{t("map.plan.estimated")}</p>}
      {!target && <ScanPanel store={store} onRemoved={onClose} />}
      {!target && <DirectionsLink store={store} />}
    </section>
  );
}
