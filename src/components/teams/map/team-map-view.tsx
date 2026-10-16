"use client";

import { Building2, Globe, List, MapIcon, MapPinned, Maximize, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { type MapStore, nextDays, storeKey, storesOnDay, worksOn } from "@/lib/teams/map";
import type { TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import type { PhotoAccess } from "./google-3d";
import type { MapLayer } from "./store-map";
import { DirectionsLink, MemberRow, StoreCount, StoreList } from "./store-list";

function MapLoading() {
  const t = useTranslations("App.teams.map");
  return (
    <div className="absolute inset-0 grid animate-pulse place-items-center bg-muted" role="status">
      <span className="text-sm text-muted-foreground">{t("loading")}</span>
    </div>
  );
}

// MapLibre (WebGL, ~200 kB gzip) is only downloaded on this screen, never with the rest of the app.
const StoreMap = dynamic(() => import("./store-map").then((m) => m.StoreMap), { ssr: false, loading: MapLoading });

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const dayNumber = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

// The map layer (drawn map, satellite, Google 3D photo) is a per-viewer convenience, remembered in this browser only.
// If storage is blocked (private window) the choice still works for the visit, it just isn't remembered.
const LAYER_KEY = "te-map-layer";
const LAYER_EVENT = "te-map-layer";
const LAYERS: MapLayer[] = ["map", "satellite", "photo"];
let layerInMemory: MapLayer = "map";
const layerStore = {
  subscribe(onChange: () => void) {
    window.addEventListener("storage", onChange);
    window.addEventListener(LAYER_EVENT, onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener(LAYER_EVENT, onChange);
    };
  },
  get(): MapLayer {
    try {
      const saved = localStorage.getItem(LAYER_KEY) as MapLayer | null;
      if (saved && LAYERS.includes(saved)) return saved;
    } catch {
      // storage blocked
    }
    return layerInMemory;
  },
  choose(next: MapLayer) {
    layerInMemory = next;
    try {
      localStorage.setItem(LAYER_KEY, next);
    } catch {
      // storage blocked: kept in memory for this visit
    }
    window.dispatchEvent(new Event(LAYER_EVENT));
  },
};

/** Opening the map from a promoter ("?focus=<assignment id>"): their store, on the first day they work this week. */
function initialFocus(members: TeamMember[], days: string[], focus: string | null) {
  const m = focus ? members.find((x) => x.id === focus && x.location) : undefined;
  const day = m ? days.find((d) => worksOn(m, d)) : undefined;
  return m && day ? { day, selected: storeKey(m) } : { day: days[0], selected: null };
}

/**
 * Team map: pick a day of the coming week, see who works where on a real 3D map, with the list beside it (desktop)
 * or a Map / List switch (phone).
 */
export function TeamMapView({ members, today, focus, photo: photoAccess }: { members: TeamMember[]; today: string; focus: string | null; photo: PhotoAccess | null }) {
  const t = useTranslations("App.teams.map");
  const days = React.useMemo(() => nextDays(today), [today]);
  const start = React.useMemo(() => initialFocus(members, days, focus), [members, days, focus]);
  const [day, setDay] = React.useState(start.day);
  const [picked, setPicked] = React.useState<string | null>(start.selected);
  const [view, setView] = React.useState<"map" | "list">("map");
  const [unavailable, setUnavailable] = React.useState(false);
  const [fitNonce, setFitNonce] = React.useState(0);
  const saved = React.useSyncExternalStore(layerStore.subscribe, layerStore.get, () => "map" as MapLayer);
  const layer: MapLayer = saved === "photo" && !photoAccess ? "map" : saved; // "3D photo" only when access is configured
  const [credits, setCredits] = React.useState("");
  const [photoFailed, setPhotoFailed] = React.useState<false | "load" | "lost">(false);
  const photo = layer === "photo";
  const mapBox = React.useRef<HTMLDivElement>(null);

  const { stores, unpinned } = React.useMemo(() => storesOnDay(members, day), [members, day]);
  const perDay = React.useMemo(() => days.map((d) => members.filter((m) => worksOn(m, d)).length), [days, members]);
  const current = stores.find((s) => s.key === picked) ?? null;
  const selected = current?.key ?? null; // a store nobody works at that day is not selected
  const live = day === today;
  const people = stores.reduce((n, s) => n + s.members.length, 0) + unpinned.length;
  const dayName = live ? t("today") : longDay.format(asDate(day));

  const markerLabel = React.useCallback(
    (s: MapStore) => t("marker", { store: s.name, count: s.members.length, state: live ? "duty" : "working" }),
    [t, live],
  );
  const markerText = React.useCallback((s: MapStore) => t(live ? "onDuty" : "working", { count: s.members.length }), [t, live]);
  const onUnavailable = React.useCallback(() => setUnavailable(true), []);
  const select = React.useCallback((key: string) => {
    setPicked(key);
    setView("map");
  }, []);

  // Phones: the map sits below the day selector, so bring it (and the store sheet) into view when a store is chosen.
  React.useEffect(() => {
    if (!selected || window.matchMedia("(min-width: 1024px)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mapBox.current?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  }, [selected]);

  if (!members.some((m) => m.status === "active" || m.status === "planned")) {
    return (
      <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
        <span className="grid size-12 place-items-center rounded-pill bg-muted"><MapPinned className="size-6" aria-hidden="true" /></span>
        <h2 className="text-xl font-semibold">{t("empty.title")}</h2>
        <p className="max-w-[48ch] text-muted-foreground">{t("empty.text")}</p>
      </div>
    );
  }

  const showMap = !unavailable;
  return (
    <div className="grid gap-4">
      {/* Day selector: native radios, so arrow keys move between days. */}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("dayPicker")}</legend>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
          {days.map((d, i) => {
            const active = d === day;
            return (
              <label
                key={d}
                className={cn(
                  "relative grid min-h-16 min-w-16 shrink-0 cursor-pointer place-items-center gap-0.5 rounded-md border px-2 py-1.5 text-center transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
                )}
              >
                <input type="radio" name="map-day" value={d} checked={active} onChange={() => setDay(d)} className="sr-only" />
                <span className="text-xs font-medium">{i === 0 ? t("today") : weekday.format(asDate(d))}</span>
                <span className="tabular text-lg font-bold leading-6">{dayNumber.format(asDate(d))}</span>
                <span className={cn("text-xs", active ? "text-primary-foreground" : "text-muted-foreground")}>{t("people", { count: perDay[i] })}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="font-medium">
          {t("summary", { day: dayName, stores: stores.length, people })}
        </p>
        {showMap && (
          <div role="radiogroup" aria-label={t("view")} className="inline-flex rounded-pill border border-input bg-card p-1 lg:hidden">
            {(["map", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                onClick={() => setView(v)}
                className={cn("inline-flex min-h-11 items-center gap-2 rounded-pill px-4 font-medium", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
              >
                {v === "map" ? <MapIcon className="size-5" aria-hidden="true" /> : <List className="size-5" aria-hidden="true" />}
                {v === "map" ? t("viewMap") : t("viewList")}
              </button>
            ))}
          </div>
        )}
      </div>
      {photoFailed && <p role="status" className="rounded-sm border border-warning bg-warning-soft px-4 py-3 text-sm font-medium text-warning">{t(photoFailed === "lost" ? "photoLost" : "photoFailed")}</p>}
      {unavailable && <p role="status" className="rounded-sm border border-warning bg-warning-soft px-4 py-3 text-sm font-medium text-warning">{t("unavailable")}</p>}

      <div className={cn("grid gap-4", showMap && "lg:grid-cols-[minmax(0,1fr)_24rem]")}>
        {showMap && (
          <div ref={mapBox} className={cn("relative h-[60dvh] min-h-80 scroll-mt-20 overflow-hidden rounded-lg border border-border bg-muted lg:h-[calc(100dvh-16rem)]", view === "list" && "max-lg:hidden")}>
            <StoreMap
              stores={stores}
              selected={selected}
              onSelect={select}
              onUnavailable={onUnavailable}
              fitNonce={fitNonce}
              live={live}
              layer={layer}
              photo={photoAccess}
              onCredits={setCredits}
              onPhotoFailed={(reason) => {
                setPhotoFailed(reason);
                layerStore.choose("map");
              }}
              label={t("region")}
              stopTourLabel={t("stopTour")}
              markerLabel={markerLabel}
              markerText={markerText}
            />
            {stores.length > 0 && (
              <Button variant="outline" size="sm" className={cn("absolute start-2 top-2 z-10 shadow-[var(--shadow-float)]", current && "max-lg:hidden")} onClick={() => { setPicked(null); setFitNonce((n) => n + 1); }}>
                <Maximize />{t("showAll")}
              </Button>
            )}
            <div role="radiogroup" aria-label={t("layer")} className={cn("absolute start-2 z-10 inline-flex rounded-pill border border-input bg-card p-1 shadow-[var(--shadow-float)]", photo ? "bottom-9" : "bottom-2", current && "max-lg:hidden")}>
              {LAYERS.filter((l) => l !== "photo" || photoAccess).map((l) => (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  aria-checked={layer === l}
                  onClick={() => {
                    setPhotoFailed(false);
                    layerStore.choose(l);
                  }}
                  className={cn("inline-flex min-h-11 items-center gap-2 rounded-pill px-3 text-sm font-medium", layer === l ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                >
                  {l === "map" ? <MapIcon className="size-4" aria-hidden="true" /> : l === "satellite" ? <Globe className="size-4" aria-hidden="true" /> : <Building2 className="size-4" aria-hidden="true" />}
                  {l === "map" ? t("layerMap") : l === "satellite" ? t("layerSatellite") : t("layerPhoto")}
                </button>
              ))}
            </div>
            {photo && (
              // Google's attribution line (Map Tiles API policies): "Google Maps" and every tile's data providers, never covered.
              <p className="absolute inset-x-0 bottom-0 z-20 truncate bg-card/90 px-3 py-1.5 text-xs text-card-foreground">
                <span className="font-semibold">Google Maps</span>{credits ? ` · ${credits}` : ""}{photoAccess?.provider === "ion" ? " · via Cesium ion" : ""}
              </p>
            )}
            {!stores.length && (
              <p className="absolute inset-x-2 top-2 z-10 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium shadow-[var(--shadow-float)]">
                {t("nobody", { day: dayName })}
              </p>
            )}
            {current && (
              // Phone and tablet only: a compact sheet at the bottom; the camera keeps the store above it (store-map.tsx).
              // From 1024px the list beside the map already shows the chosen store, so nothing covers the map.
              <div className={cn("absolute inset-x-2 z-10 grid max-h-[42%] gap-1 overflow-y-auto rounded-lg border border-border bg-card px-3 pb-3 pt-2 shadow-[var(--shadow-float)] lg:hidden", photo ? "bottom-9" : "bottom-2")}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 className="truncate font-semibold">{current.name}</h2>
                    <StoreCount store={current} live={live} />
                  </div>
                  <Button variant="ghost" size="icon" className="-me-1 shrink-0" onClick={() => { setPicked(null); setFitNonce((n) => n + 1); }} aria-label={t("close")}><X /></Button>
                </div>
                <ul className="divide-y divide-border">{current.members.map((m) => <MemberRow key={m.id} member={m} live={live} />)}</ul>
                <DirectionsLink store={current} />
              </div>
            )}
          </div>
        )}
        <StoreList
          stores={stores}
          unpinned={unpinned}
          selected={selected}
          onSelect={select}
          live={live}
          empty={t("nobody", { day: dayName })}
          className={cn(showMap && view === "map" && "max-lg:hidden")}
        />
      </div>
    </div>
  );
}
