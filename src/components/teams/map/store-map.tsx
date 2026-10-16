"use client";

import { Pause } from "lucide-react";
import { type ExpressionSpecification, type GeoJSONSource, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./store-map.css";
import { useTheme } from "next-themes";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { DEFAULT_CENTER, MAP_STYLES, type MapStore, SATELLITE } from "@/lib/teams/map";
import { metresPerDegree } from "@/lib/teams/outline";
import { cn } from "@/lib/utils";
import { initials } from "../format";
import { currentStyle, hasWebGL, prepareMapLibre } from "./maplibre";
import type { Google3D, PhotoAccess, PhotoStore } from "./google-3d";
import { type SignLayer, signLayer } from "./sign-layer";
import { storeShape } from "./store-kit";

export type MapLayer = "map" | "satellite" | "photo";

export type StoreMapProps = {
  stores: MapStore[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** No WebGL, or the style/tiles did not load: the parent shows the list instead. */
  onUnavailable: () => void;
  /** Bumped by "Show all": frame the whole team again. */
  fitNonce: number;
  /** Today's view shows a live dot on stores where people are on duty. */
  live: boolean;
  /** Drawn map, satellite imagery under the labels, or Google's photorealistic 3D ("photo", needs `photoKey`). */
  layer: MapLayer;
  /** Access to Google's 3D tiles (Google key or Cesium ion token), when configured. */
  photo: PhotoAccess | null;
  /** Google's data attributions for the 3D photo tiles on screen ("" when not shown). */
  onCredits: (credits: string) => void;
  /** Google 3D could not start ("load") or the browser stopped it ("lost"): the parent goes back to the drawn map. */
  onPhotoFailed: (reason: "load" | "lost") => void;
  label: string;
  /** Text of the button that stops the tour around a chosen store. */
  stopTourLabel: string;
  markerLabel: (s: MapStore) => string;
  markerText: (s: MapStore) => string;
};

const FRAME = { pitch: 55, bearing: -17 };
/** Close to street level: past about 72° the horizon enters the view, so the sky and the haze show behind the buildings. */
const STORE_PITCH = 75;
/** On the 3D photo: less tilt and a little closer, so the store and its street are sharp (far tiles are coarse). */
const PHOTO_PITCH = 62;
const PHOTO_ZOOM_BONUS = 0.4;
/** Markers stand on the store's pin; the chosen one floats above the roof so the facade stays visible. */
const OFFSET: [number, number] = [0, -6];
const LIFTED: [number, number] = [0, -34];
/** The tour of a chosen store: a short look at the shop front, then one slow turn around the building. */
const TOUR_DELAY = 1500;
const TOUR_MS = 24_000;
/** Anything the user does on the map ends the tour. */
const INTERRUPTS = ["pointerdown", "wheel", "keydown", "touchstart"] as const;
/** Below 1024px a sheet covers the bottom of the map when a store is chosen (team-map-view.tsx). */
const hasSheet = () => !window.matchMedia("(min-width: 1024px)").matches;
const NO_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Colours come from the design tokens of the current theme, so the map follows light and dark. */
function tokens() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const dark = document.documentElement.classList.contains("dark");
  return {
    accent: v("--accent"), accentStrong: v("--accent-strong"), building: v("--muted"),
    bg: v("--bg"), sky: v(dark ? "--panel" : "--primary"),
    // Hypermarket kit: light hall, petrol canopy, blue glass, grey car park with light bays.
    hall: v(dark ? "--border-strong" : "--surface"), canopy: v("--primary"), glass: v("--info-fg"),
    roof: v(dark ? "--border" : "--muted"), cap: v(dark ? "--border" : "--border-strong"), parking: v(dark ? "--muted" : "--border-strong"), bay: v(dark ? "--ink-muted" : "--surface"),
    pole: v("--ink-muted"),
  };
}

function storeKits(stores: MapStore[], selected: string | null): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: stores.flatMap((s) => storeShape(s).features(s.key === selected)) };
}

/** The city's own 3D buildings (from the style, or ours for the dark style): faded in the store view. */
const cityBuildings = (map: MapLibreMap) => map.getStyle().layers.filter((l) => l.type === "fill-extrusion" && l.id !== "te-stores").map((l) => l.id);

/**
 * Store view: the neighbouring buildings turn translucent so the hypermarket stands out (and real buildings that happen
 * to stand where a demo pin was dropped don't cut through it). City view: back to normal.
 */
function focusBuildings(map: MapLibreMap, focused: boolean, satellite: boolean) {
  for (const id of cityBuildings(map)) {
    map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 600, delay: 0 });
    // On satellite imagery the real roofs are in the photo, so the drawn city buildings step aside.
    map.setPaintProperty(id, "fill-extrusion-opacity", satellite ? 0 : focused ? 0.06 : 0.8);
  }
}

/** Satellite imagery just under the labels (roads and areas of the drawn map are covered, names stay readable). */
function addSatellite(map: MapLibreMap, visible: boolean) {
  const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  map.addSource("te-satellite", { type: "raster", ...SATELLITE, tiles: [...SATELLITE.tiles] });
  map.addLayer({ id: "te-satellite", type: "raster", source: "te-satellite", layout: { visibility: visible ? "visible" : "none" } }, firstLabel);
}

/** A 25 m circle around the pin, for stores without a building outline. */
function circleRing(s: MapStore): [number, number][] {
  const dLat = 25 / 111_320;
  const dLng = dLat / Math.cos((s.lat * Math.PI) / 180);
  const ring = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * 2 * Math.PI;
    return [s.lng + Math.cos(a) * dLng, s.lat + Math.sin(a) * dLat] as [number, number];
  });
  ring.push(ring[0]);
  return ring;
}

/** The team's buildings to outline on the 3D photo: the real outline when known, a circle otherwise. */
const photoStores = (stores: MapStore[], selected: string | null): PhotoStore[] =>
  stores.map((s) => ({ key: s.key, ring: s.footprint?.length ? s.footprint : circleRing(s), selected: s.key === selected }));

/** Text colour (readable on the coral accent) and the app's font, for the store names painted on the signs. */
const signLook = () => ({
  color: getComputedStyle(document.documentElement).getPropertyValue("--on-accent").trim(),
  font: getComputedStyle(document.body).fontFamily,
});

/** Sky and light for a cinematic tilt, 3D buildings if the style has none (the dark one), the team's hypermarkets in 3D. */
function addLayers(map: MapLibreMap, stores: MapStore[], selected: string | null, signs: SignLayer | null, satellite: boolean) {
  const c = tokens();
  // Brand sky (petrol) fading into a light haze at the horizon. Only visible past about 72° of tilt (the store view).
  map.setSky({ "sky-color": c.sky, "horizon-color": c.bg, "fog-color": c.bg, "sky-horizon-blend": 0.85, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.25, "atmosphere-blend": 0.9 });
  map.setLight({ anchor: "viewport", intensity: 0.35, position: [1.2, 200, 40] });
  addSatellite(map, satellite);
  const hasBuildings = map.getStyle().layers.some((l) => l.type === "fill-extrusion");
  if (!hasBuildings && map.getSource("openmaptiles")) {
    map.addLayer({
      id: "te-buildings",
      type: "fill-extrusion",
      source: "openmaptiles",
      "source-layer": "building",
      minzoom: 14,
      paint: {
        "fill-extrusion-color": c.building,
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.85,
      },
    });
  }
  map.addSource("te-stores", { type: "geojson", data: storeKits(stores, selected) });
  const brand: ExpressionSpecification = ["case", ["==", ["get", "selected"], 1], c.accentStrong, c.accent];
  map.addLayer({
    id: "te-stores",
    type: "fill-extrusion",
    source: "te-stores",
    paint: {
      "fill-extrusion-color": [
        "match", ["get", "part"],
        ["sign", "panel"], brand,
        "canopy", c.canopy,
        "glass", c.glass,
        "roof", c.roof,
        "cap", c.cap,
        "parking", c.parking,
        "bay", c.bay,
        "pole", c.pole,
        c.hall,
      ],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-height": ["get", "height"],
      "fill-extrusion-opacity": 1,
    },
  });
  if (signs) map.addLayer(signs); // the store names, on the sign bands
}

/**
 * One slow turn around a store, ending where it started (facing the shop front). The view's centre circles the
 * building's centre, so the building stays in place while the camera goes round it. Returns a function that stops it.
 */
function orbit(m: MapLibreMap, around: [number, number], done: () => void): () => void {
  const from = m.getCenter();
  const bearing = m.getBearing();
  const k = metresPerDegree(around[1]);
  const dx = (from.lng - around[0]) * k.x;
  const dy = (from.lat - around[1]) * k.y;
  let elapsed = 0;
  let last = performance.now();
  let frame = 0;
  const step = (now: number) => {
    elapsed += Math.min(now - last, 50); // a hidden tab pauses the turn instead of skipping it
    last = now;
    const t = Math.min(1, elapsed / TOUR_MS);
    const turn = 2 * Math.PI * (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2); // eases in and out
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    // The offset turns clockwise with the bearing, like the compass.
    m.jumpTo({ center: [around[0] + (dx * cos + dy * sin) / k.x, around[1] + (dy * cos - dx * sin) / k.y], bearing: bearing + (turn * 180) / Math.PI });
    if (t < 1) frame = requestAnimationFrame(step);
    else done();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

/**
 * A focusable marker: up to three promoter avatars, a live dot today, and a short text (status never by colour alone).
 * On the 3D photo it is compact (avatars only, the store name and status stay in its label, the list and the sheet)
 * so it hides as little of the real street as possible.
 * MapLibre moves the outer element with a transform, so the entrance animation lives on the inner button.
 */
function markerElement(s: MapStore, index: number, label: string, text: string, live: boolean, compact: boolean, onClick: () => void) {
  const outer = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.dataset.name = s.name;
  button.dataset.text = text;
  button.style.animationDelay = `${index * 70}ms`;
  button.dataset.compact = String(compact);
  button.className =
    "flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-pill border border-border bg-card py-1 ps-1 text-sm font-semibold text-card-foreground shadow-[var(--shadow-float)] transition-transform duration-[var(--dur-fast)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[selected=true]:scale-110 data-[selected=true]:border-primary data-[compact=false]:pe-3 data-[compact=true]:pe-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-75 motion-safe:fill-mode-backwards motion-safe:duration-300";
  const faces = document.createElement("span");
  faces.className = "flex -space-x-2";
  faces.setAttribute("aria-hidden", "true");
  for (const m of s.members.slice(0, 3)) {
    const face = document.createElement("span");
    face.className = cn("grid size-8 place-items-center rounded-pill text-xs font-bold ring-2 ring-card", live ? "bg-success-soft text-success" : "bg-info-soft text-info");
    face.textContent = initials(m.promoter.name);
    faces.append(face);
  }
  if (s.members.length > 3) {
    const more = document.createElement("span");
    more.className = "grid size-8 place-items-center rounded-pill bg-muted text-xs font-bold ring-2 ring-card";
    more.textContent = `+${s.members.length - 3}`;
    faces.append(more);
  }
  button.append(faces);
  if (live) {
    // "Live" dot: the ping is transform/opacity only and stops with reduced motion.
    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    dot.className = "relative flex size-2.5";
    const ping = document.createElement("span");
    ping.className = "absolute inline-flex size-full rounded-pill bg-success opacity-75 motion-safe:animate-ping";
    const core = document.createElement("span");
    core.className = "relative inline-flex size-2.5 rounded-pill bg-success";
    dot.append(ping, core);
    button.append(dot);
  }
  if (!compact) {
    const caption = document.createElement("span");
    caption.setAttribute("aria-hidden", "true");
    caption.className = "max-w-48 truncate";
    caption.textContent = text;
    button.append(caption);
  }
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  outer.append(button);
  return outer;
}

/** The real 3D map (MapLibre + OpenFreeMap). Loaded only on the Team map screen. */
export function StoreMap({ stores, selected, onSelect, onUnavailable, fitNonce, live, layer, photo, onCredits, onPhotoFailed, label, stopTourLabel, markerLabel, markerText }: StoreMapProps) {
  const satellite = layer === "satellite";
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const markers = React.useRef<Map<string, Marker>>(new Map());
  const signs = React.useRef<SignLayer | null>(null);
  const photoOverlay = React.useRef<Google3D | null>(null);
  const [touring, setTouring] = React.useState(false);
  const stopTour = React.useRef<(() => void) | null>(null);
  const latest = React.useRef({ stores, selected, onSelect, onUnavailable, satellite, layer, onCredits, onPhotoFailed });
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    latest.current = { stores, selected, onSelect, onUnavailable, satellite, layer, onCredits, onPhotoFailed };
  });

  // Create the map once, wide and flat: the first camera move below is the intro.
  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!hasWebGL()) {
      latest.current.onUnavailable();
      return;
    }
    prepareMapLibre();
    signs.current = signLayer(signLook);
    signs.current.setStores(latest.current.stores);
    const m = new MapLibreMap({
      container: el,
      style: currentStyle(),
      center: DEFAULT_CENTER,
      zoom: 9.6,
      pitch: 0,
      bearing: 0,
      maxPitch: 80,
      attributionControl: { compact: true },
    });
    map.current = m;
    m.addControl(new NavigationControl({ visualizePitch: true }), "top-right");

    let loaded = false;
    const giveUp = window.setTimeout(() => { if (!loaded) latest.current.onUnavailable(); }, 15_000);
    m.on("error", (e) => {
      console.warn("Team map:", e.error?.message ?? e);
      if (!loaded) latest.current.onUnavailable();
    });
    m.on("style.load", () => {
      // Again after each theme switch.
      const now = latest.current;
      addLayers(m, now.stores, now.selected, signs.current, now.satellite);
      focusBuildings(m, now.stores.some((x) => x.key === now.selected), now.satellite);
    });
    m.once("load", () => {
      loaded = true;
      window.clearTimeout(giveUp);
      setReady(true);
    });

    const placed = markers.current;
    return () => {
      window.clearTimeout(giveUp);
      for (const mk of placed.values()) mk.remove();
      placed.clear();
      m.remove();
      map.current = null;
    };
  }, []);

  // Follow the app theme.
  const firstTheme = React.useRef(theme);
  React.useEffect(() => {
    if (theme === firstTheme.current) return;
    firstTheme.current = theme;
    map.current?.setStyle(MAP_STYLES[theme]);
  }, [theme]);

  // Markers follow the data (rebuilt when the stores or the day change, with a short staggered entrance).
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const placed = markers.current;
    for (const mk of placed.values()) mk.remove();
    placed.clear();
    stores.forEach((s, i) => {
      const el = markerElement(s, i, markerLabel(s), markerText(s), live, layer === "photo", () => latest.current.onSelect(s.key));
      placed.set(s.key, new Marker({ element: el, anchor: "bottom", offset: s.key === latest.current.selected ? LIFTED : OFFSET }).setLngLat([s.lng, s.lat]).addTo(m));
    });
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(stores, latest.current.selected));
    signs.current?.setStores(stores);
    photoOverlay.current?.setStores(photoStores(stores, latest.current.selected));
  }, [stores, ready, live, layer, markerLabel, markerText]);

  // Map / Satellite switch.
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getLayer("te-satellite")) return;
    m.setLayoutProperty("te-satellite", "visibility", satellite ? "visible" : "none");
    focusBuildings(m, latest.current.stores.some((x) => x.key === latest.current.selected), satellite);
  }, [satellite, ready]);

  // "3D photo": Google's photorealistic tiles in a layer right above the map canvas and below the markers, moved with
  // the MapLibre camera on every frame. Only that layer is visible there (the drawn map and our stores are under it).
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || layer !== "photo" || !photo) return;
    let alive = true;
    let overlay: Google3D | null = null;
    const host = document.createElement("div");
    host.className = "te-photo absolute inset-0";
    const sync = () => {
      const c = m.getCenter();
      const p = m.getPadding();
      overlay?.setCamera({ longitude: c.lng, latitude: c.lat, zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { top: p.top ?? 0, bottom: p.bottom ?? 0, left: p.left ?? 0, right: p.right ?? 0 } });
    };
    import("./google-3d")
      .then(async ({ createGoogle3D }) => {
        if (!alive) return;
        m.getCanvas().insertAdjacentElement("afterend", host);
        const made = await createGoogle3D(host, photo, (credits) => latest.current.onCredits(credits), () => latest.current.onPhotoFailed("lost"));
        if (!alive) return made.destroy();
        overlay = made;
        photoOverlay.current = made;
        made.setStores(photoStores(latest.current.stores, latest.current.selected));
        sync();
        m.on("move", sync);
        m.on("resize", sync);
      })
      .catch((e) => {
        console.warn("Google 3D:", e);
        latest.current.onPhotoFailed("load");
      });
    return () => {
      alive = false;
      m.off("move", sync);
      m.off("resize", sync);
      overlay?.destroy();
      photoOverlay.current = null;
      host.remove();
      latest.current.onCredits("");
    };
  }, [layer, photo, ready]);

  // Camera: the intro flight on load, a flight to the chosen store, or framing the whole team ("Show all", another day).
  // These flights are the page's one orchestrated moment; with reduced motion they are jumps.
  const intro = React.useRef(true);
  const storeKeys = stores.map((s) => s.key).join("\n");
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const list = latest.current.stores;
    for (const [key, mk] of markers.current) {
      const button = mk.getElement().firstElementChild as HTMLElement | null;
      if (!button) continue;
      button.dataset.selected = String(key === selected);
      mk.setOffset(key === selected ? LIFTED : OFFSET);
    }
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(list, selected));
    focusBuildings(m, Boolean(list.find((x) => x.key === selected)), latest.current.satellite);
    photoOverlay.current?.setStores(photoStores(list, selected));

    const still = reducedMotion();
    const first = intro.current;
    intro.current = false;
    const s = list.find((x) => x.key === selected);
    if (s) {
      // Keep the store in the part of the map the sheet does not cover.
      const padding = hasSheet() ? { ...NO_PADDING, bottom: Math.round(m.getContainer().clientHeight * 0.36) } : NO_PADDING;
      // Straight at the facade: the real building's shop front, or the generic hypermarket's.
      const shape = storeShape(s);
      const onPhoto = latest.current.layer === "photo";
      // Store zooms are made for a map about 720px wide: on a phone, step back so the whole building still fits.
      const narrow = Math.max(0, Math.log2(720 / m.getContainer().clientWidth));
      const zoom = (onPhoto ? Math.min(19.4, shape.zoom + PHOTO_ZOOM_BONUS) : shape.zoom) - narrow;
      m.flyTo({ center: shape.focus, zoom, pitch: onPhoto ? PHOTO_PITCH : STORE_PITCH, bearing: shape.bearing, padding, duration: still ? 0 : first ? 2800 : 1600 });
      if (still) return;

      // Once there, the tour: any touch, click, wheel or key on the map, or the "Stop the tour" button, ends it.
      const box = m.getContainer();
      let wait: number | undefined;
      let stopTurn: (() => void) | undefined;
      const finish = () => {
        window.clearTimeout(wait);
        stopTurn?.();
        stopTurn = undefined;
        for (const type of INTERRUPTS) box.removeEventListener(type, finish);
        stopTour.current = null;
        setTouring(false);
      };
      const arrived = () => {
        const off = Math.abs(((m.getBearing() - shape.bearing + 540) % 360) - 180);
        if (off > 1 || Math.abs(m.getZoom() - zoom) > 0.05) return; // the user took over during the flight
        for (const type of INTERRUPTS) box.addEventListener(type, finish, { passive: true });
        stopTour.current = finish;
        wait = window.setTimeout(() => {
          setTouring(true);
          stopTurn = orbit(m, [s.lng, s.lat], finish);
        }, TOUR_DELAY);
      };
      m.once("moveend", arrived);
      return () => {
        m.off("moveend", arrived);
        finish();
      };
    }
    if (!list.length) return;
    const bounds = new LngLatBounds();
    for (const x of list) bounds.extend([x.lng, x.lat]);
    m.setPadding(NO_PADDING); // drop the sheet padding of a previous store view
    const narrow = m.getContainer().clientWidth < 640;
    const camera = m.cameraForBounds(bounds, { padding: narrow ? 60 : 110, maxZoom: 14.5, ...FRAME });
    if (!camera) return;
    const target = { ...camera, ...FRAME };
    if (still) m.jumpTo(target);
    else if (first) m.flyTo({ ...target, duration: 2800, curve: 1.6 });
    else m.easeTo({ ...target, duration: 1000 });
  }, [selected, ready, storeKeys, fitNonce, layer]);

  return (
    // MapLibre's CSS makes its container `position: relative`, so the container fills a positioned wrapper instead.
    <div className="absolute inset-0">
      <div ref={container} role="region" aria-label={label} className="te-map size-full" />
      {touring && (
        // Moving for more than 5 seconds, so it can be stopped (WCAG 2.2.2). Phones hide "Show all" while a store is chosen.
        <Button variant="outline" size="sm" className="absolute start-2 top-2 z-10 shadow-[var(--shadow-float)] lg:start-auto lg:end-16" onClick={() => {
          stopTour.current?.();
          map.current?.getCanvas().focus({ preventScroll: true }); // the button goes away: keep the keyboard on the map
        }}>
          <Pause />{stopTourLabel}
        </Button>
      )}
    </div>
  );
}
