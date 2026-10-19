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
import { currentStyle, foldAttribution, hasWebGL, prepareMapLibre } from "./maplibre";
import type { Google3D, PhotoAccess, PhotoStore } from "./google-3d";
import { type SignLayer, signLayer } from "./sign-layer";
import { type Stand, type StorePlan, storePlan } from "./store-floor";
import { storeShape } from "./store-kit";

export type MapLayer = "map" | "satellite" | "photo";

/**
 * What the map shows on top of the day's stores while the PM finds cover or plans visits; the camera frames `points`
 * each time `id` changes.
 */
export type MapGuide = {
  id: string;
  points: [number, number][];
  /** Dashed lines with a label halfway (cover: from each candidate's store to the store to cover). */
  links: { from: [number, number]; to: [number, number]; label: string }[];
  /** A route through these points, in order, with a label for each leg (visit plan). */
  path: [number, number][];
  pathLabels: string[];
  /** Small pins that are not stores of the day: where candidates work, the PM's position. */
  pins: { key: string; at: [number, number]; text: string; kind: "candidate" | "you" }[];
  /** Visit order shown on store markers. */
  order: Record<string, number>;
};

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
  /** Cover candidates or the visit plan, drawn over the stores. */
  guide: MapGuide | null;
  markerLabel: (s: MapStore) => string;
  markerText: (s: MapStore) => string;
  /** Store plan: the chosen store opened up, its shelves and stands drawn inside the real building. */
  inside: boolean;
  /** The stand picked on the plan or in the list (`Stand.key`). */
  stand: string | null;
  onStand: (key: string) => void;
  standLabel: (s: Stand) => string;
  standText: (s: Stand) => string;
  /** Placing a stand: a pin stays in the middle of the map, the PM moves the map under it. */
  placing: boolean;
  /** Where that pin is after each move, [lng, lat]. */
  onAim: (at: [number, number]) => void;
  /** Where the stand will go instead, when the pin is on a spot a stand can't take (placement.ts): a dashed ring. */
  snap?: [number, number] | null;
  /** Walking in: the camera dives to the shop entrance, then `onEntered` opens the walk-through. */
  entering: boolean;
  onEntered: () => void;
};

const FRAME = { pitch: 55, bearing: -17 };
/** Store plan: high enough to see down every aisle, low enough to read the shelves as 3D. */
const PLAN_PITCH = 50;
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
    // Store plan: light floor, darker walls, grey shelves, flat outlines for empty stands (stands use the accent).
    floor: v(dark ? "--border" : "--surface"), shelf: v(dark ? "--ink-muted" : "--border-strong"), empty: v(dark ? "--border-strong" : "--border"),
  };
}

/** The team's stores in 3D; the chosen one shows its inside when the store plan is open. */
function storeKits(stores: MapStore[], selected: string | null, plan: StorePlan | null, stand: string | null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: stores.flatMap((s) =>
      plan && s.key === selected
        ? plan.features.map((f) => (f.properties?.stand ? { ...f, properties: { ...f.properties, selected: f.properties.stand === stand ? 1 : 0 } } : f))
        : storeShape(s).features(s.key === selected),
    ),
  };
}

/** Store names on the sign bands, except on the store whose plan is open (its walls are cut down). */
const signedStores = (stores: MapStore[], selected: string | null, plan: StorePlan | null) => (plan ? stores.filter((s) => s.key !== selected) : stores);

/**
 * The city's own 3D buildings (from the style, or ours for the dark style): faded in the store view.
 * None while a style is loading (theme switch): `style.load` fades them again once it is there.
 */
const cityBuildings = (map: MapLibreMap) => (map.getStyle()?.layers ?? []).filter((l) => l.type === "fill-extrusion" && l.id !== "te-stores").map((l) => l.id);

/**
 * Store view: the neighbouring buildings turn translucent so the hypermarket stands out (and real buildings that happen
 * to stand where a demo pin was dropped don't cut through it). City view: back to normal.
 * Store plan: they go away, since even a faint building around the store hides its inside (depth buffer).
 */
function focusBuildings(map: MapLibreMap, focused: boolean | "plan", satellite: boolean) {
  for (const id of cityBuildings(map)) {
    map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 600, delay: 0 });
    // On satellite imagery the real roofs are in the photo, so the drawn city buildings step aside.
    map.setPaintProperty(id, "fill-extrusion-opacity", satellite || focused === "plan" ? 0 : focused ? 0.06 : 0.8);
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
function addLayers(map: MapLibreMap, stores: MapStore[], selected: string | null, plan: StorePlan | null, stand: string | null, signs: SignLayer | null, satellite: boolean) {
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
  map.addSource("te-stores", { type: "geojson", data: storeKits(stores, selected, plan, stand) });
  const brand: ExpressionSpecification = ["case", ["==", ["get", "selected"], 1], c.accentStrong, c.accent];
  map.addLayer({
    id: "te-stores",
    type: "fill-extrusion",
    source: "te-stores",
    paint: {
      "fill-extrusion-color": [
        "case",
        // A stand made from a model: its brand's colour.
        ["all", ["match", ["get", "part"], ["stand", "empty"], true, false], ["!=", ["coalesce", ["get", "colour"], ""], ""]], ["to-color", ["get", "colour"]],
        ["match", ["get", "part"],
        ["sign", "panel", "stand"], brand,
        "floor", c.floor,
        ["wall", "cap"], c.cap,
        "shelf", c.shelf,
        "empty", c.empty,
        "canopy", c.canopy,
        "glass", c.glass,
        "roof", c.roof,
        "parking", c.parking,
        "bay", c.bay,
        "pole", c.pole,
        c.hall],
      ],
      "fill-extrusion-base": ["get", "base"],
      "fill-extrusion-height": ["get", "height"],
      "fill-extrusion-opacity": 1,
    },
  });
  if (signs) map.addLayer(signs); // the store names, on the sign bands
}

/** Lucide's "triangle-alert" (ISC licence), for markers built outside React. */
const WARNING_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';

/** Lucide's "store" (ISC licence): a catalog store nobody works at that day. */
const STORE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>';

/** A small pin for the guide: where a cover candidate works, or "You". Not focusable: the panel lists the same. */
function guidePin(pin: MapGuide["pins"][number]) {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.className =
    pin.kind === "you"
      ? "flex items-center gap-1.5 rounded-pill bg-card py-1 pe-2.5 ps-1 text-xs font-semibold text-card-foreground shadow-[var(--shadow-float)]"
      : "rounded-pill border-2 border-dashed border-primary bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground shadow-[var(--shadow-float)]";
  if (pin.kind === "you") {
    const dot = document.createElement("span");
    dot.className = "size-3.5 rounded-pill bg-info ring-4 ring-info-soft";
    el.append(dot);
  }
  el.append(pin.text);
  return el;
}

const SVG = "http://www.w3.org/2000/svg";

/** The pin in the middle of the map while a stand is placed: a ring and a dot, in the petrol primary colour. */
const CROSSHAIR =
  '<svg width="44" height="44" viewBox="0 0 44 44" fill="none" class="text-primary drop-shadow"><circle cx="22" cy="22" r="13" stroke="currentColor" stroke-width="3"/><circle cx="22" cy="22" r="3.5" fill="currentColor"/><path d="M22 2v8M22 34v8M2 22h8M34 22h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

/** Lines and labels of the guide, in screen space (redrawn as the camera moves), between the photo and the markers. */
function drawGuide(svg: SVGSVGElement, m: MapLibreMap, guide: MapGuide | null) {
  svg.replaceChildren();
  if (!guide) return;
  const at = (p: [number, number]) => m.project(p);
  const make = (tag: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
    return el;
  };
  const label = (x: number, y: number, text: string) => {
    const t = make("text", { x, y, "text-anchor": "middle", "dominant-baseline": "central", "paint-order": "stroke", "stroke-width": 5, "stroke-linejoin": "round", class: "fill-foreground stroke-card text-xs font-semibold" });
    t.textContent = text;
  };
  if (guide.path.length > 1) {
    const points = guide.path.map((p) => { const q = at(p); return `${q.x},${q.y}`; }).join(" ");
    make("polyline", { points, fill: "none", "stroke-width": 8, "stroke-linecap": "round", "stroke-linejoin": "round", class: "stroke-card" });
    make("polyline", { points, fill: "none", "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round", class: "stroke-primary" });
    guide.path.slice(1).forEach((p, i) => {
      const [a, b] = [at(guide.path[i]), at(p)];
      if (guide.pathLabels[i]) label((a.x + b.x) / 2, (a.y + b.y) / 2, guide.pathLabels[i]);
    });
  }
  for (const link of guide.links) {
    const [a, b] = [at(link.from), at(link.to)];
    make("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, "stroke-width": 6, "stroke-linecap": "round", class: "stroke-card" });
    make("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, "stroke-width": 2.5, "stroke-dasharray": "7 6", "stroke-linecap": "round", class: "stroke-primary" });
    label((a.x + b.x) / 2, (a.y + b.y) / 2, link.label);
  }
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
function markerElement(s: MapStore, index: number, label: string, text: string, live: boolean, compact: boolean, stop: number | undefined, onClick: () => void) {
  const outer = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.dataset.name = s.name;
  button.dataset.text = text;
  button.style.animationDelay = `${index * 70}ms`;
  button.dataset.compact = String(compact);
  button.dataset.uncovered = String(s.uncovered);
  button.className =
    "relative flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-pill border border-border bg-card py-1 ps-1 text-sm font-semibold text-card-foreground shadow-[var(--shadow-float)] transition-transform duration-[var(--dur-fast)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[selected=true]:scale-110 data-[selected=true]:border-primary data-[compact=false]:pe-3 data-[compact=true]:pe-1 data-[uncovered=true]:border-2 data-[uncovered=true]:border-dashed data-[uncovered=true]:border-warning data-[uncovered=true]:bg-warning-soft motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-75 motion-safe:fill-mode-backwards motion-safe:duration-300";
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
  if (!s.members.length) {
    // Nobody there that day: a warning sign for a gap, a store sign for a catalog store (the caption says it in words).
    const sign = document.createElement("span");
    sign.setAttribute("aria-hidden", "true");
    sign.className = cn("grid size-8 place-items-center rounded-pill bg-card", s.uncovered ? "text-warning" : "text-muted-foreground");
    sign.innerHTML = s.uncovered ? WARNING_ICON : STORE_ICON;
    faces.append(sign);
  }
  button.append(faces);
  if (stop !== undefined) {
    const badge = document.createElement("span");
    badge.setAttribute("aria-hidden", "true");
    badge.className = "absolute -start-2 -top-2 grid size-6 place-items-center rounded-pill bg-primary text-xs font-bold text-primary-foreground ring-2 ring-card";
    badge.textContent = String(stop);
    button.append(badge);
  }
  if (live && !s.uncovered && s.members.length) {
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

/**
 * A stand on the store plan: the avatars of who works there that day and the stand's name, or a dashed "nobody" tag.
 * Focusable, labelled; the panel beside or under the map lists the same stands.
 */
function standElement(s: Stand, index: number, label: string, text: string, live: boolean, onClick: () => void) {
  const outer = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.dataset.empty = String(!s.members.length);
  button.style.animationDelay = `${index * 70}ms`;
  button.className =
    "flex min-h-11 min-w-11 items-center gap-1.5 rounded-pill border border-border bg-card py-1 pe-3 ps-1 text-xs font-semibold text-card-foreground shadow-[var(--shadow-float)] transition-transform duration-[var(--dur-fast)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[selected=true]:scale-110 data-[selected=true]:border-2 data-[selected=true]:border-primary data-[empty=true]:border-dashed data-[empty=true]:border-input data-[empty=true]:ps-3 data-[empty=true]:text-muted-foreground motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-75 motion-safe:fill-mode-backwards motion-safe:duration-300";
  if (s.members.length) {
    const faces = document.createElement("span");
    faces.className = "flex -space-x-2";
    faces.setAttribute("aria-hidden", "true");
    for (const m of s.members.slice(0, 2)) {
      const face = document.createElement("span");
      face.className = cn("grid size-8 place-items-center rounded-pill text-xs font-bold ring-2 ring-card", live ? "bg-success-soft text-success" : "bg-info-soft text-info");
      face.textContent = initials(m.promoter.name);
      faces.append(face);
    }
    if (s.members.length > 2) {
      const more = document.createElement("span");
      more.className = "grid size-8 place-items-center rounded-pill bg-muted text-xs font-bold ring-2 ring-card";
      more.textContent = `+${s.members.length - 2}`;
      faces.append(more);
    }
    button.append(faces);
  }
  const caption = document.createElement("span");
  caption.setAttribute("aria-hidden", "true");
  caption.className = "max-w-32 truncate";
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
export function StoreMap({ stores, selected, onSelect, onUnavailable, fitNonce, live, layer, photo, onCredits, onPhotoFailed, label, stopTourLabel, guide, markerLabel, markerText, inside, stand, onStand, standLabel, standText, placing, onAim, snap = null, entering, onEntered }: StoreMapProps) {
  const satellite = layer === "satellite";
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const markers = React.useRef<Map<string, Marker>>(new Map());
  const signs = React.useRef<SignLayer | null>(null);
  const photoOverlay = React.useRef<Google3D | null>(null);
  const [touring, setTouring] = React.useState(false);
  const stopTour = React.useRef<(() => void) | null>(null);
  const current = stores.find((s) => s.key === selected) ?? null;
  const plan = React.useMemo(() => (inside && current ? storePlan(current, null) : null), [inside, current]);
  const latest = React.useRef({ stores, selected, onSelect, onUnavailable, satellite, layer, onCredits, onPhotoFailed, guide, plan, stand, onStand, onAim, onEntered });
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    latest.current = { stores, selected, onSelect, onUnavailable, satellite, layer, onCredits, onPhotoFailed, guide, plan, stand, onStand, onAim, onEntered };
  });

  const orderKey = guide ? JSON.stringify(guide.order) : "";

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
    foldAttribution(m);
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
      addLayers(m, now.stores, now.selected, now.plan, now.stand, signs.current, now.satellite);
      focusBuildings(m, now.plan ? "plan" : now.stores.some((x) => x.key === now.selected), now.satellite);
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
      // Leaving the page and coming back (Next keeps it, hidden, and runs this effect again) builds a new map: nothing
      // may touch it before its style has loaded.
      setReady(false);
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
      const el = markerElement(s, i, markerLabel(s), markerText(s), live, layer === "photo", latest.current.guide?.order[s.key], () => latest.current.onSelect(s.key));
      placed.set(s.key, new Marker({ element: el, anchor: "bottom", offset: s.key === latest.current.selected ? LIFTED : OFFSET }).setLngLat([s.lng, s.lat]).addTo(m));
      el.hidden = Boolean(latest.current.plan) && s.key === latest.current.selected;
    });
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(stores, latest.current.selected, latest.current.plan, latest.current.stand));
    signs.current?.setStores(signedStores(stores, latest.current.selected, latest.current.plan));
    photoOverlay.current?.setStores(photoStores(stores, latest.current.selected));
  }, [stores, ready, live, layer, markerLabel, markerText, orderKey]);

  // The guide: lines in an SVG layer above the photo and below the markers, pins as small markers.
  const guideSvg = React.useRef<SVGSVGElement | null>(null);
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "pointer-events-none absolute inset-0 size-full overflow-visible");
    (m.getCanvasContainer().querySelector(".te-photo") ?? m.getCanvas()).insertAdjacentElement("afterend", svg);
    guideSvg.current = svg;
    const draw = () => drawGuide(svg, m, latest.current.guide);
    draw();
    m.on("move", draw);
    m.on("resize", draw);
    return () => {
      m.off("move", draw);
      m.off("resize", draw);
      svg.remove();
      guideSvg.current = null;
    };
  }, [ready]);
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (guideSvg.current) drawGuide(guideSvg.current, m, guide);
    const pins = (guide?.pins ?? []).map((pin) => new Marker({ element: guidePin(pin), anchor: "bottom", offset: [0, -4] }).setLngLat(pin.at).addTo(m));
    return () => {
      for (const pin of pins) pin.remove();
    };
  }, [guide, ready]);

  // Map / Satellite switch.
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getLayer("te-satellite")) return;
    m.setLayoutProperty("te-satellite", "visibility", satellite ? "visible" : "none");
    focusBuildings(m, latest.current.plan ? "plan" : latest.current.stores.some((x) => x.key === latest.current.selected), satellite);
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
  const guideId = guide?.id ?? null;
  const storeKeys = stores.map((s) => s.key).join("\n");
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const list = latest.current.stores;
    const open = latest.current.plan;
    for (const [key, mk] of markers.current) {
      const button = mk.getElement().firstElementChild as HTMLElement | null;
      if (!button) continue;
      button.dataset.selected = String(key === selected);
      mk.setOffset(key === selected ? LIFTED : OFFSET);
      mk.getElement().hidden = Boolean(open) && key === selected; // its stands take its place
    }
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(list, selected, open, latest.current.stand));
    signs.current?.setStores(signedStores(list, selected, open));
    focusBuildings(m, open ? "plan" : Boolean(list.find((x) => x.key === selected)), latest.current.satellite);
    photoOverlay.current?.setStores(photoStores(list, selected));

    const still = reducedMotion();
    const first = intro.current;
    intro.current = false;

    // Finding cover or planning visits: frame everything the guide shows, above the phone sheet.
    const g = latest.current.guide;
    if (g?.points.length) {
      const bounds = new LngLatBounds();
      for (const p of g.points) bounds.extend(p);
      const sheet = hasSheet() ? Math.round(m.getContainer().clientHeight * 0.45) : 0;
      m.setPadding(NO_PADDING);
      const view = { pitch: 45, bearing: m.getBearing() };
      const camera = m.cameraForBounds(bounds, { padding: { top: 70, bottom: 50 + sheet, left: 50, right: 70 }, maxZoom: 15.5, ...view });
      if (camera) m.easeTo({ ...camera, ...view, duration: still ? 0 : 1000 });
      return;
    }

    const s = list.find((x) => x.key === selected);
    if (s && open) {
      // Store plan: the whole floor from above the entrance (the shop front at the bottom), above the phone sheet.
      const bounds = new LngLatBounds();
      for (const p of open.outline) bounds.extend(p);
      const height = m.getContainer().clientHeight;
      const sheet = hasSheet() ? Math.round(height * 0.45) : 0;
      m.setPadding(NO_PADDING);
      const view = { pitch: PLAN_PITCH, bearing: storeShape(s).bearing };
      // Fit with even padding (uneven padding makes cameraForBounds step far back), then make room for the sheet.
      const camera = m.cameraForBounds(bounds, { padding: sheet ? 24 : 48, maxZoom: 21, ...view });
      if (!camera) return;
      const zoom = (camera.zoom ?? 18) - Math.log2(height / Math.max(1, height - sheet));
      m.easeTo({ center: camera.center, zoom, ...view, padding: { ...NO_PADDING, bottom: sheet }, duration: still ? 0 : 1200 });
      return;
    }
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
  }, [selected, ready, storeKeys, fitNonce, layer, guideId, plan]);

  // Stands of the open store plan: avatars on each stand, rebuilt with the plan (another day, other promoters).
  const stands = React.useRef<Map<string, Marker>>(new Map());
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !plan) return;
    const placed = stands.current;
    plan.stands.forEach((s, i) => {
      const el = standElement(s, i, standLabel(s), standText(s), live, () => latest.current.onStand(s.key));
      placed.set(s.key, new Marker({ element: el, anchor: "bottom", offset: [0, -4] }).setLngLat(s.at).addTo(m));
    });
    // Stands a few metres apart are closer than their tags on screen: the tag further back moves up until it is clear.
    const declutter = () => {
      const taken: { l: number; r: number; t: number; b: number }[] = [];
      const items = plan.stands
        .map((s) => ({ p: m.project(s.at), mk: placed.get(s.key)! }))
        .sort((a, b) => b.p.y - a.p.y); // nearest the camera first
      for (const { p, mk } of items) {
        const { width, height } = mk.getElement().getBoundingClientRect();
        const box = (lift: number) => ({ l: p.x - width / 2, r: p.x + width / 2, b: p.y - 4 - lift, t: p.y - 4 - lift - height });
        let lift = 0;
        while (lift < 240 && taken.some((o) => { const n = box(lift); return n.l < o.r && n.r > o.l && n.t < o.b && n.b > o.t; })) lift += 6;
        taken.push(box(lift));
        mk.setOffset([0, -4 - lift]);
      }
    };
    const frame = requestAnimationFrame(declutter); // once the tags have their size
    m.on("move", declutter);
    return () => {
      cancelAnimationFrame(frame);
      m.off("move", declutter);
      for (const mk of placed.values()) mk.remove();
      placed.clear();
    };
  }, [plan, ready, live, standLabel, standText]);

  // The picked stand: darker block, raised avatar tag.
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !plan) return;
    for (const [key, mk] of stands.current) {
      const button = mk.getElement().firstElementChild as HTMLElement | null;
      if (button) button.dataset.selected = String(key === stand);
      mk.getElement().style.zIndex = key === stand ? "1" : ""; // the picked stand's tag above its neighbours
    }
    (m.getSource("te-stores") as GeoJSONSource | undefined)?.setData(storeKits(latest.current.stores, latest.current.selected, plan, stand));
    // Close enough to read the stand and its neighbours, even in a big store.
    const at = plan.stands.find((s) => s.key === stand)?.at;
    if (!at) return;
    const padding = hasSheet() ? { ...NO_PADDING, bottom: Math.round(m.getContainer().clientHeight * 0.45) } : NO_PADDING; // above the phone sheet
    m.easeTo({ center: at, zoom: Math.max(m.getZoom(), 19), padding, duration: reducedMotion() ? 0 : 800 });
  }, [stand, plan, ready]);

  // Walking in: a short dive to the shop entrance at street level, then the walk-through takes over.
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !entering || !current) return;
    const go = () => latest.current.onEntered();
    if (reducedMotion()) {
      go();
      return;
    }
    const shape = storeShape(current);
    m.flyTo({ center: shape.focus, zoom: Math.min(21.5, shape.zoom + 2.4), pitch: 76, bearing: shape.bearing, padding: NO_PADDING, duration: 1400 });
    m.once("moveend", go);
    return () => {
      m.off("moveend", go);
    };
  }, [entering, ready, current]);

  // Placing a stand (S4-7): a pin in the middle of the map; a tap on the map brings that spot under it, and after each
  // move the parent learns where the pin is on the plan (or that it is outside the store).
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !placing || !current) return;
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.className = "pointer-events-none grid size-11 place-items-center";
    el.innerHTML = CROSSHAIR;
    const pin = new Marker({ element: el, anchor: "center" }).setLngLat(m.getCenter()).addTo(m);
    const tag = stands.current.get(latest.current.stand ?? "")?.getElement(); // the stand being placed: the pin shows it
    if (tag) tag.hidden = true;
    const follow = () => pin.setLngLat(m.getCenter());
    const aim = () => latest.current.onAim(m.getCenter().toArray() as [number, number]);
    const tap = (e: { lngLat: { lng: number; lat: number } }) => m.easeTo({ center: [e.lngLat.lng, e.lngLat.lat], duration: reducedMotion() ? 0 : 300 });
    m.getCanvasContainer().classList.add("te-placing");
    // Start on the stand, close up; the pin is the middle of the part of the map the phone sheet leaves visible.
    const sheet = hasSheet() ? Math.round(m.getContainer().clientHeight * 0.45) : 0;
    const from = latest.current.plan?.stands.find((x) => x.key === latest.current.stand)?.at ?? m.getCenter();
    m.easeTo({ center: from, zoom: Math.max(m.getZoom(), 19), padding: { ...NO_PADDING, bottom: sheet }, duration: reducedMotion() ? 0 : 800 });
    // A phone turned or a window resized while placing: keep the pin above the sheet, where the PM can see it.
    const resize = () => m.easeTo({ padding: { ...NO_PADDING, bottom: hasSheet() ? Math.round(m.getContainer().clientHeight * 0.45) : 0 }, duration: 0 });
    follow();
    aim();
    m.on("move", follow);
    m.on("moveend", aim);
    m.on("click", tap);
    m.on("resize", resize);
    return () => {
      m.off("move", follow);
      m.off("moveend", aim);
      m.off("click", tap);
      m.off("resize", resize);
      m.getCanvasContainer().classList.remove("te-placing");
      if (tag) tag.hidden = false;
      pin.remove();
    };
  }, [placing, ready, current]);

  // The free spot the stand goes to when the pin is somewhere it can't stand: a dashed ring, so the PM sees it first.
  React.useEffect(() => {
    const m = map.current;
    if (!m || !ready || !placing || !snap) return;
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.className = "pointer-events-none size-10 rounded-full border-[3px] border-dashed border-primary bg-primary/15";
    const ring = new Marker({ element: el, anchor: "center" }).setLngLat(snap).addTo(m);
    return () => {
      ring.remove();
    };
  }, [placing, ready, snap]);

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
