"use client";

import { LngLatBounds, Map as MapLibreMap, Marker, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import * as React from "react";
import { bearing } from "@/lib/logistics/route-plan";
import { currentStyle, DEFAULT_CENTER, foldAttribution, hasWebGL, prepareMapLibre, reducedMotion, token } from "./maplibre";
import { TruckLayer } from "./truck-layer";

type Point = { lat: number; lng: number };
export type LiveStop = Point & { label: string; done: boolean };
export type LiveTruck = Point & { heading: number | null };

const dot = (cls: string, text: string) => {
  const el = document.createElement("span");
  el.className = `grid size-8 place-items-center rounded-pill border-2 border-background text-xs font-bold shadow ${cls}`;
  el.textContent = text;
  return el;
};
const line = (coordinates: [number, number][] | null) => ({
  type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: coordinates ?? [] },
});

/**
 * The live delivery map, shared by the brand (overview) and the driver (drive): tilted, with the buildings in 3D, the
 * run along the roads (`path` faint, `remaining` strong), the depot and numbered stops, and the 3D truck gliding to each
 * new position over `moveMs`. `follow`: the camera rides with the truck and turns with its heading. Two fingers to pan
 * on a phone so the page still scrolls (overview); the drive view owns the screen.
 */
export default function LiveMap({ depot, stops, truck, path, remaining, follow, mode, moveMs, label, onUnavailable }: {
  depot: Point | null;
  stops: LiveStop[];
  truck: LiveTruck | null;
  path: [number, number][] | null;
  remaining: [number, number][] | null;
  follow: boolean;
  mode: "overview" | "drive";
  moveMs: number;
  label: string;
  onUnavailable: () => void;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const layer = React.useRef<TruckLayer | null>(null);
  const markers = React.useRef<Marker[]>([]);
  const lastTruck = React.useRef<LiveTruck | null>(null);
  const [ready, setReady] = React.useState(false);
  const latest = React.useRef(onUnavailable);
  React.useEffect(() => { latest.current = onUnavailable; });

  // The map: created once, tilted; the route lines are added when the style is loaded.
  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!hasWebGL()) return latest.current();
    prepareMapLibre();
    const m = new MapLibreMap({
      container: el, style: currentStyle(), center: DEFAULT_CENTER, zoom: 12, pitch: mode === "drive" ? 60 : 50, maxPitch: 70,
      cooperativeGestures: mode === "overview", attributionControl: { compact: true },
    });
    foldAttribution(m);
    let loaded = false;
    m.on("load", () => {
      loaded = true;
      const color = token("--primary") || "#0F6B63";
      m.addSource("path", { type: "geojson", data: line(null) });
      m.addSource("remaining", { type: "geojson", data: line(null) });
      m.addLayer({ id: "path", type: "line", source: "path", paint: { "line-color": color, "line-width": 4, "line-opacity": 0.35 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "remaining", type: "line", source: "remaining", paint: { "line-color": color, "line-width": 7, "line-opacity": 0.9 }, layout: { "line-cap": "round", "line-join": "round" } });
      setReady(true);
    });
    // Only a map that never loaded is unavailable: a tile failing later just leaves a gap (offline, areas not seen yet).
    m.on("error", () => { if (!loaded) latest.current(); });
    map.current = m;
    return () => { m.remove(); map.current = null; layer.current = null; setReady(false); };
  }, [mode]);

  // Lines of the run.
  React.useEffect(() => {
    if (!ready || !map.current) return;
    (map.current.getSource("path") as GeoJSONSource).setData(line(path));
    (map.current.getSource("remaining") as GeoJSONSource).setData(line(remaining));
  }, [ready, path, remaining]);

  // Depot and stops; the first time, the overview frames the whole run.
  const stopsKey = JSON.stringify([depot, stops]);
  const framed = React.useRef(false);
  React.useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = [
      ...(depot ? [new Marker({ element: dot("bg-foreground text-background", "D") }).setLngLat([depot.lng, depot.lat]).addTo(m)] : []),
      ...stops.map((s) => new Marker({ element: dot(s.done ? "bg-success text-background" : "bg-primary text-primary-foreground", s.label) }).setLngLat([s.lng, s.lat]).addTo(m)),
    ];
    if (!framed.current && mode === "overview") {
      framed.current = true;
      const points = [...(depot ? [depot] : []), ...stops, ...(truck ? [truck] : [])];
      if (points.length > 1) {
        const b = new LngLatBounds();
        for (const p of points) b.extend([p.lng, p.lat]);
        m.fitBounds(b, { padding: 56, maxZoom: 15, pitch: 50, duration: 0 });
      } else if (points[0]) m.jumpTo({ center: [points[0].lng, points[0].lat], zoom: 14 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stopsKey` stands for depot and stops (new objects on each refresh)
  }, [ready, stopsKey, mode]);

  // The truck: added once, then glides; its heading comes from the phone, else from the way it moved.
  React.useEffect(() => {
    const m = map.current;
    if (!ready || !m || !truck) return;
    const prev = lastTruck.current;
    const moved = prev && (Math.abs(prev.lat - truck.lat) > 2e-5 || Math.abs(prev.lng - truck.lng) > 2e-5);
    const heading = truck.heading ?? (moved && prev ? bearing(prev, truck) : (layer.current?.current().heading ?? 0));
    lastTruck.current = truck;
    if (!layer.current) {
      layer.current = new TruckLayer({ lng: truck.lng, lat: truck.lat, heading }, token("--primary") || "#0F6B63", reducedMotion());
      m.addLayer(layer.current);
    } else layer.current.moveTo({ lng: truck.lng, lat: truck.lat, heading }, moveMs);
    if (follow) {
      m.easeTo({
        center: [truck.lng, truck.lat], bearing: mode === "drive" ? heading : m.getBearing(), pitch: mode === "drive" ? 60 : Math.max(m.getPitch(), 50),
        zoom: mode === "drive" ? 16.5 : Math.max(m.getZoom(), 14.5), duration: reducedMotion() ? 0 : moveMs, easing: (t) => t,
        // A drive view shows more road ahead: the truck sits low on the screen.
        offset: mode === "drive" ? [0, (container.current?.clientHeight ?? 0) * 0.1] : [0, 0],
      });
    }
  }, [ready, truck, follow, mode, moveMs]);

  // MapLibre's own CSS makes the map element `position: relative`, so it sizes from this absolute wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={container} role="img" aria-label={label} className="lg-map size-full" />
    </div>
  );
}
