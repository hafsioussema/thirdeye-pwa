"use client";

import { Building2, Globe, List, MapIcon, MapPinned, Maximize, Route, ScanEye, TriangleAlert, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { CatalogStore } from "@/lib/stores/schemas";
import type { Candidate } from "@/lib/teams/cover";
import { knownStores, type MapStore, nextDays, storeKey, storesOnDay, worksOn } from "@/lib/teams/map";
import type { TeamMember } from "@/lib/teams/schemas";
import { planVisits } from "@/lib/teams/visits";
import { cn } from "@/lib/utils";
import { formatKm, initials } from "../format";
import { AddStoreDialog } from "./add-store-dialog";
import { RemoveStore } from "./remove-store";
import { CoverPanel, SAME_STORE_KM } from "./cover-panel";
import type { PhotoAccess } from "./google-3d";
import { lngLatOfSpot, placementAt, type Stand } from "./store-floor";
import type { MapGuide, MapLayer } from "./store-map";
import { CoverHint, DirectionsLink, MemberRow, StoreCount, StoreList } from "./store-list";
import { StorePlanPanel } from "./store-plan";
import { VisitPlan } from "./visit-plan";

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

function WalkLoading() {
  const t = useTranslations("App.teams.map");
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background" role="status">
      <span className="text-muted-foreground">{t("walk.loading")}</span>
    </div>
  );
}

// three.js and the walk-through are downloaded only when the PM walks into a store.
const StoreWalk = dynamic(() => import("./walk/store-walk"), { ssr: false, loading: WalkLoading });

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

// From 1024px the list sits beside the map and the panels (cover, visits) take its place; below, they go in the sheet.
const wideQuery = "(min-width: 1024px)";
const wideStore = {
  subscribe(onChange: () => void) {
    const mq = window.matchMedia(wideQuery);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  },
  get: () => window.matchMedia(wideQuery).matches,
};

/** What the PM is doing on the map besides looking: finding cover for a store, or planning the day's visits. */
type Task = { kind: "cover"; store: string; member: TeamMember | null } | { kind: "visits" };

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
export function TeamMapView({ members, catalog, today, focus, photo: photoAccess }: { members: TeamMember[]; catalog: CatalogStore[]; today: string; focus: string | null; photo: PhotoAccess | null }) {
  const t = useTranslations("App.teams.map");
  const days = React.useMemo(() => nextDays(today), [today]);
  const start = React.useMemo(() => initialFocus(members, days, focus), [members, days, focus]);
  const [day, setDay] = React.useState(start.day);
  const [picked, setPicked] = React.useState<string | null>(start.selected);
  const [view, setView] = React.useState<"map" | "list">("map");
  const [unavailable, setUnavailable] = React.useState(false);
  const [fitNonce, setFitNonce] = React.useState(0);
  // Store plan (S4-6): the chosen store opened up, with its stands and who works on each.
  const [inside, setInside] = React.useState(false);
  const [stand, setStand] = React.useState<string | null>(null);
  // Placing a stand on the plan (S4-7): which one, and where the pin in the middle of the map is.
  const [placing, setPlacing] = React.useState<string | null>(null);
  const [aim, setAim] = React.useState<[number, number] | null>(null);
  // Walking in the store: the camera dives to the entrance on the map, then the walk-through opens.
  const [walk, setWalk] = React.useState<"entering" | "open" | null>(null);
  const [walkLost, setWalkLost] = React.useState(false);
  const saved = React.useSyncExternalStore(layerStore.subscribe, layerStore.get, () => "map" as MapLayer);
  const [credits, setCredits] = React.useState("");
  const [photoFailed, setPhotoFailed] = React.useState<false | "load" | "lost">(false);
  const mapBox = React.useRef<HTMLDivElement>(null);
  const wide = React.useSyncExternalStore(wideStore.subscribe, wideStore.get, () => false);
  const [task, setTask] = React.useState<Task | null>(null);
  const [candidates, setCandidates] = React.useState<Candidate[]>([]);
  const [notice, setNotice] = React.useState<string | null>(null);
  // The PM's position for the visit plan: asked only when they tap "Plan my visits", kept in this page only.
  const [here, setHere] = React.useState<{ lat: number; lng: number } | "locating" | null>(null);

  const { stores, unpinned } = React.useMemo(() => storesOnDay(members, day, catalog), [members, day, catalog]);
  // Every store already on the map, any day: "Add a store" shows it instead of adding the same place twice.
  const known = React.useMemo(() => knownStores(members, catalog), [members, catalog]);
  const perDay = React.useMemo(() => days.map((d) => members.filter((m) => worksOn(m, d)).length), [days, members]);
  const gapsPerDay = React.useMemo(() => days.map((d) => storesOnDay(members, d).stores.filter((s) => s.uncovered).length), [days, members]);
  const current = stores.find((s) => s.key === picked) ?? null;
  // Where the stand being placed goes: the pin's spot, or the nearest free one (placement.ts).
  const placement = React.useMemo(() => (placing && aim && current ? placementAt(current, placing, aim) : null), [placing, aim, current]);
  const snap = React.useMemo(() => (current && placement?.problem ? lngLatOfSpot(current, placement.spot) : null), [current, placement]);
  const selected = current?.key ?? null; // a store nobody works at that day is not selected
  const live = day === today;
  const people = stores.reduce((n, s) => n + s.members.length, 0) + unpinned.length;
  const staffed = stores.filter((s) => s.members.length).length;
  const gaps = stores.filter((s) => s.uncovered).length;
  const dayName = live ? t("today") : longDay.format(asDate(day));
  const position = here && here !== "locating" ? here : null;
  const visitable = React.useMemo(() => stores.filter((s) => !s.uncovered && s.members.length > 0), [stores]);
  const plan = React.useMemo(() => planVisits(visitable, position), [visitable, position]);
  const cover = task?.kind === "cover" && current?.key === task.store ? task : null;
  const visits = task?.kind === "visits" && plan.stops.length > 0;
  const planOpen = inside && current !== null && !task;
  // "3D photo" only when access is configured, and not on the store plan: the inside of a store is not in the photo.
  const layer: MapLayer = saved === "photo" && (!photoAccess || planOpen) ? "map" : saved;
  const photo = layer === "photo";

  const markerLabel = React.useCallback(
    (s: MapStore) => (s.uncovered ? t("markerUncovered", { store: s.name }) : !s.members.length ? t("markerEmpty", { store: s.name }) : t("marker", { store: s.name, count: s.members.length, state: live ? "duty" : "working" })),
    [t, live],
  );
  const markerText = React.useCallback((s: MapStore) => (s.uncovered ? t("needsCover") : !s.members.length ? t("noPromoter") : t(live ? "onDuty" : "working", { count: s.members.length })), [t, live]);
  const standLabel = React.useCallback(
    (s: Stand) => (s.members.length ? t("plan.standLabel", { place: s.place ?? t("plan.noPlace"), names: s.members.map((m) => m.promoter.name).join(", ") }) : t("plan.standEmpty", { place: s.place ?? t("plan.noPlace") })),
    [t],
  );
  const standText = React.useCallback((s: Stand) => s.place ?? t("plan.noPlace"), [t]);
  const onUnavailable = React.useCallback(() => setUnavailable(true), []);
  const select = React.useCallback((key: string) => {
    setPicked(key);
    setView("map");
    setTask(null);
    setInside(false);
    setStand(null);
    setPlacing(null);
  }, []);
  const seeInside = React.useCallback((key: string) => {
    setPicked(key);
    setView("map");
    setTask(null);
    setInside(true);
    setStand(null);
  }, []);
  const leaveInside = React.useCallback(() => {
    setInside(false);
    setStand(null);
    setPlacing(null);
  }, []);
  const place = React.useCallback((key: string | null) => {
    setPlacing(key);
    if (key) setStand(key); // the camera goes to the stand first
  }, []);
  const startCover = React.useCallback((key: string, member: TeamMember | null) => {
    setInside(false);
    setPlacing(null);
    setPicked(key);
    setView("map");
    setNotice(null);
    setCandidates([]);
    setTask({ kind: "cover", store: key, member });
  }, []);
  const closeTask = React.useCallback(() => {
    setTask(null);
    setCandidates([]);
  }, []);
  const coverDone = React.useCallback((message: string) => {
    setNotice(message);
    setTask(null);
    setCandidates([]);
  }, []);

  function planVisitsNow() {
    setPicked(null);
    setInside(false);
    setView("map");
    setNotice(null);
    setTask({ kind: "visits" });
    if (position || !("geolocation" in navigator)) return;
    setHere("locating");
    navigator.geolocation.getCurrentPosition(
      (p) => setHere({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setHere(null), // refused or unavailable: the plan starts from the first store
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }

  // What the map draws for the task: lines from where candidates work, or the route with numbered stores.
  const guide = React.useMemo<MapGuide | null>(() => {
    if (cover && current) {
      const at: [number, number] = [current.lng, current.lat];
      // Lines from the five nearest other stores (someone who already works here needs no line).
      const near = candidates.filter((c) => c.from && c.km !== null && c.km >= SAME_STORE_KM).slice(0, 5);
      const from = (c: Candidate): [number, number] => [c.from!.lng, c.from!.lat];
      return {
        id: `cover:${current.key}:${near.map((c) => c.id).join(",")}`,
        points: [at, ...near.map(from)],
        links: near.map((c) => ({ from: from(c), to: at, label: formatKm(c.km!) })),
        path: [],
        pathLabels: [],
        pins: near.map((c) => ({ key: c.id, at: from(c), text: initials(c.name), kind: "candidate" as const })),
        order: {},
      };
    }
    if (visits) {
      const start: [number, number][] = position ? [[position.lng, position.lat]] : [];
      const route: [number, number][] = [...start, ...plan.stops.map((s): [number, number] => [s.lng, s.lat])];
      return {
        id: `visits:${day}:${plan.stops.map((s) => s.key).join(",")}:${position ? "you" : ""}`,
        points: route,
        links: [],
        path: route,
        pathLabels: (position ? plan.legs : plan.legs.slice(1)).map(formatKm),
        pins: position ? [{ key: "you", at: start[0], text: t("visits.youPin"), kind: "you" as const }] : [],
        order: Object.fromEntries(plan.stops.map((s, i) => [s.key, i + 1])),
      };
    }
    return null;
  }, [cover, current, candidates, visits, position, plan, day, t]);

  const enter = React.useCallback(() => {
    setWalkLost(false);
    setWalk("entering");
  }, []);
  const entered = React.useCallback(() => setWalk("open"), []);
  const leaveWalk = React.useCallback((reason?: "lost") => {
    setWalk(null);
    setWalkLost(reason === "lost");
    setFitNonce((n) => n + 1); // back to the whole plan
  }, []);

  const panel = planOpen && current ? (
    <StorePlanPanel store={current} team={members} today={today} day={day} live={live} dayName={dayName} stand={stand} onStand={setStand} placing={placing} onPlacing={place} placement={placement} onReplace={(m) => startCover(current.key, m)} onEnter={enter} onClose={leaveInside} />
  ) : cover && current ? (
    <CoverPanel key={`${current.key}:${cover.member?.id ?? ""}`} store={current} member={cover.member} day={day} today={today} members={members} onCandidates={setCandidates} onClose={closeTask} onDone={coverDone} />
  ) : visits ? (
    <VisitPlan plan={plan} dayName={dayName} from={here === "locating" ? "locating" : position ? "you" : "first"} onClose={closeTask} />
  ) : null;

  // Phones: the map sits below the day selector, so bring it (and the store sheet) into view when a store is chosen.
  React.useEffect(() => {
    if (!selected || window.matchMedia("(min-width: 1024px)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mapBox.current?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  }, [selected]);

  if (!members.some((m) => m.status === "active" || m.status === "planned") && !catalog.length) {
    return (
      <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
        <span className="grid size-12 place-items-center rounded-pill bg-muted"><MapPinned className="size-6" aria-hidden="true" /></span>
        <h2 className="text-xl font-semibold">{t("empty.title")}</h2>
        <p className="max-w-[48ch] text-muted-foreground">{t("empty.text")}</p>
        <AddStoreDialog near={null} known={known} onAdded={(key) => setPicked(key)} />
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
                <input type="radio" name="map-day" value={d} checked={active} onChange={() => { setDay(d); setTask(null); setNotice(null); setStand(null); setPlacing(null); }} className="sr-only" />
                {gapsPerDay[i] > 0 && (
                  <span className="absolute -end-1.5 -top-1.5 grid size-5 place-items-center rounded-pill bg-warning-soft text-warning ring-2 ring-card" title={t("gapsOnDay", { count: gapsPerDay[i] })}>
                    <TriangleAlert className="size-3" aria-hidden="true" />
                    <span className="sr-only">{t("gapsOnDay", { count: gapsPerDay[i] })}</span>
                  </span>
                )}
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
          {t("summary", { day: dayName, stores: staffed, people })}
          {gaps > 0 && <span className="text-warning">{` · ${t("gapsOnDay", { count: gaps })}`}</span>}
        </p>
        <AddStoreDialog near={current ? { lat: current.lat, lng: current.lng } : stores[0] ? { lat: stores[0].lat, lng: stores[0].lng } : null} known={known} onAdded={(key) => { setPicked(key); setView("map"); }} />
        {showMap && visitable.length > 0 && (
          <Button variant="outline" size="sm" onClick={planVisitsNow} aria-pressed={task?.kind === "visits"}>
            <Route />{t("visits.button")}
          </Button>
        )}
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
      {notice && <p role="status" className="rounded-sm border border-success bg-success-soft px-4 py-3 text-sm font-medium text-success">{notice}</p>}
      {walkLost && <p role="status" className="rounded-sm border border-warning bg-warning-soft px-4 py-3 text-sm font-medium text-warning">{t("walk.lost")}</p>}
      {walk === "open" && planOpen && current && (
        <StoreWalk
          store={current}
          team={members}
          day={day}
          live={live}
          today={today}
          dayName={dayName}
          onClose={leaveWalk}
          onReplace={(m) => { setWalk(null); startCover(current.key, m); }}
          onCover={() => { setWalk(null); startCover(current.key, null); }}
        />
      )}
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
              label={planOpen && current ? t("plan.region", { store: current.name }) : t("region")}
              stopTourLabel={t("stopTour")}
              guide={guide}
              markerLabel={markerLabel}
              markerText={markerText}
              inside={planOpen}
              stand={stand}
              onStand={setStand}
              placing={planOpen && placing !== null}
              onAim={setAim}
              snap={snap}
              entering={walk === "entering" && planOpen}
              onEntered={entered}
              standLabel={standLabel}
              standText={standText}
            />
            {stores.length > 0 && (
              <Button variant="outline" size="sm" className={cn("absolute start-2 top-2 z-10 shadow-[var(--shadow-float)]", (current || panel) && "max-lg:hidden")} onClick={() => { setPicked(null); leaveInside(); setFitNonce((n) => n + 1); }}>
                <Maximize />{t("showAll")}
              </Button>
            )}
            <div role="radiogroup" aria-label={t("layer")} className={cn("absolute start-2 z-10 inline-flex rounded-pill border border-input bg-card p-1 shadow-[var(--shadow-float)]", photo ? "bottom-9" : "bottom-2", (current || panel) && "max-lg:hidden")}>
              {LAYERS.filter((l) => l !== "photo" || (photoAccess && !planOpen)).map((l) => (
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
            {panel && !wide ? (
              // Phone and tablet: finding cover or the visit plan in a taller sheet; the camera frames above it.
              <div data-plan-scroll className={cn("absolute inset-x-2 z-10 max-h-[50%] overflow-y-auto rounded-lg border border-border bg-card px-3 pb-3 pt-2 shadow-[var(--shadow-float)]", photo ? "bottom-9" : "bottom-2")}>
                {panel}
              </div>
            ) : current && (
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
                {current.uncovered && <CoverHint store={current} onCover={() => startCover(current.key, null)} />}
                {current.members.length > 0 && (
                  <ul className="divide-y divide-border">{current.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => startCover(current.key, m)} />)}</ul>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => seeInside(current.key)}><ScanEye />{t("plan.seeInside")}<span className="sr-only">: {current.name}</span></Button>
                  <DirectionsLink store={current} />
                </div>
                <RemoveStore store={current} onRemoved={() => setPicked(null)} />
              </div>
            )}
          </div>
        )}
        {panel && wide ? (
          <div data-plan-scroll className="lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto lg:pe-1">{panel}</div>
        ) : (
          <StoreList
            stores={stores}
            unpinned={unpinned}
            selected={selected}
            onSelect={select}
            onCover={startCover}
            onInside={seeInside}
            live={live}
            empty={t("nobody", { day: dayName })}
            className={cn(showMap && view === "map" && "max-lg:hidden")}
          />
        )}
      </div>
    </div>
  );
}
