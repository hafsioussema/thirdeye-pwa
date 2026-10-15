"use client";

import { type ExpressionSpecification, type GeoJSONSource, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./store-map.css";
import { useTheme } from "next-themes";
import * as React from "react";
import { DEFAULT_CENTER, MAP_STYLES, type MapStore } from "@/lib/teams/map";
import { cn } from "@/lib/utils";
import { initials } from "../format";
import { currentStyle, hasWebGL, prepareMapLibre } from "./maplibre";
import { facade, storeKit } from "./store-kit";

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
  label: string;
  markerLabel: (s: MapStore) => string;
  markerText: (s: MapStore) => string;
};

const FRAME = { pitch: 55, bearing: -17 };
/** Close to street level: past about 72° the horizon enters the view, so the sky and the haze show behind the buildings. */
const STORE_VIEW = { zoom: 17.8, pitch: 75, bearing: -28 };
/** The hypermarket's facade faces the camera of the store view (store-kit.ts). */
const FACING = STORE_VIEW.bearing;
/** Markers stand on the store's pin; the chosen one floats above the roof so the facade stays visible. */
const OFFSET: [number, number] = [0, -6];
const LIFTED: [number, number] = [0, -34];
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
  return { type: "FeatureCollection", features: stores.flatMap((s) => storeKit(s, s.key === selected, FACING)) };
}

/** The city's own 3D buildings (from the style, or ours for the dark style): faded in the store view. */
const cityBuildings = (map: MapLibreMap) => map.getStyle().layers.filter((l) => l.type === "fill-extrusion" && l.id !== "te-stores").map((l) => l.id);

/**
 * Store view: the neighbouring buildings turn translucent so the hypermarket stands out (and real buildings that happen
 * to stand where a demo pin was dropped don't cut through it). City view: back to normal.
 */
function focusBuildings(map: MapLibreMap, focused: boolean) {
  for (const id of cityBuildings(map)) {
    map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 600, delay: 0 });
    map.setPaintProperty(id, "fill-extrusion-opacity", focused ? 0.06 : 0.8);
  }
}

/** Sky and light for a cinematic tilt, 3D buildings if the style has none (the dark one), the team's hypermarkets in 3D. */
function addLayers(map: MapLibreMap, stores: MapStore[], selected: string | null) {
  const c = tokens();
  // Brand sky (petrol) fading into a light haze at the horizon. Only visible past about 72° of tilt (the store view).
  map.setSky({ "sky-color": c.sky, "horizon-color": c.bg, "fog-color": c.bg, "sky-horizon-blend": 0.85, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.25, "atmosphere-blend": 0.9 });
  map.setLight({ anchor: "viewport", intensity: 0.35, position: [1.2, 200, 40] });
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
}

/**
 * A focusable marker: up to three promoter avatars, a live dot today, and a short text (status never by colour alone).
 * MapLibre moves the outer element with a transform, so the entrance animation lives on the inner button.
 */
function markerElement(s: MapStore, index: number, label: string, text: string, live: boolean, onClick: () => void) {
  const outer = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.dataset.name = s.name;
  button.dataset.text = text;
  button.style.animationDelay = `${index * 70}ms`;
  button.className =
    "flex min-h-11 items-center gap-2 rounded-pill border border-border bg-card py-1 ps-1 pe-3 text-sm font-semibold text-card-foreground shadow-[var(--shadow-float)] transition-transform duration-[var(--dur-fast)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[selected=true]:scale-110 data-[selected=true]:border-primary motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-75 motion-safe:fill-mode-backwards motion-safe:duration-300";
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
  const caption = document.createElement("span");
  caption.setAttribute("aria-hidden", "true");
  caption.dataset.caption = "";
  caption.className = "max-w-48 truncate";
  caption.textContent = text;
  button.append(caption);
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  outer.append(button);
  return outer;
}

/** The real 3D map (MapLibre + OpenFreeMap). Loaded only on the Team map screen. */
export function StoreMap({ stores, selected, onSelect, onUnavailable, fitNonce, live, label, markerLabel, markerText }: StoreMapProps) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const markers = React.useRef<Map<string, Marker>>(new Map());
  const latest = React.useRef({ stores, selected, onSelect, onUnavailable });
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    latest.current = { stores, selected, onSelect, onUnavailable };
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
      addLayers(m, latest.current.stores, latest.current.selected);
      focusBuildings(m, latest.current.stores.some((x) => x.key === latest.current.selected));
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
      const el = markerElement(s, i, markerLabel(s), markerText(s), live, () => latest.current.onSelect(s.key));
      placed.set(s.key, new Marker({ element: el, anchor: "bottom", offset: s.key === latest.current.selected ? LIFTED : OFFSET }).setLngLat([s.lng, s.lat]).addTo(m));
    });
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(stores, latest.current.selected));
  }, [stores, ready, live, markerLabel, markerText]);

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
      const caption = button.querySelector<HTMLElement>("[data-caption]");
      if (caption) caption.textContent = key === selected ? `${button.dataset.name} · ${button.dataset.text}` : (button.dataset.text ?? "");
    }
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(list, selected));
    focusBuildings(m, Boolean(list.find((x) => x.key === selected)));

    const still = reducedMotion();
    const first = intro.current;
    intro.current = false;
    const s = list.find((x) => x.key === selected);
    if (s) {
      // Keep the store in the part of the map the sheet does not cover.
      const padding = hasSheet() ? { ...NO_PADDING, bottom: Math.round(m.getContainer().clientHeight * 0.36) } : NO_PADDING;
      m.flyTo({ center: facade(s, FACING), ...STORE_VIEW, padding, duration: still ? 0 : first ? 2800 : 1600 });
      return;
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
  }, [selected, ready, storeKeys, fitNonce]);

  return (
    // MapLibre's CSS makes its container `position: relative`, so the container fills a positioned wrapper instead.
    <div className="absolute inset-0">
      <div ref={container} role="region" aria-label={label} className="te-map size-full" />
    </div>
  );
}
