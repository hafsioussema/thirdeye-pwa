"use client";

import { LngLatBounds, Map as MapLibreMap, Marker, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import * as React from "react";
import { currentStyle, DEFAULT_CENTER, foldAttribution, hasWebGL, prepareMapLibre, token } from "./maplibre";

type Point = { lat: number; lng: number };
export type TourStop = Point & { label: string; done: boolean };

const dot = (cls: string, text: string) => {
  const el = document.createElement("span");
  el.className = `grid size-8 place-items-center rounded-pill border-2 border-background text-xs font-bold shadow ${cls}`;
  el.textContent = text;
  return el;
};

/**
 * A delivery run on the map: the depot, the numbered stops joined in driving order, and the driver, who moves without the
 * map being rebuilt (the brand's page refreshes the position every few seconds). Two fingers to pan on a phone, so the
 * page still scrolls.
 */
export default function TourMap({ depot, stops, driver, label, onUnavailable }: { depot: Point | null; stops: TourStop[]; driver: Point | null; label: string; onUnavailable: () => void }) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const markers = React.useRef<Marker[]>([]);
  const driverMarker = React.useRef<Marker | null>(null);
  const latest = React.useRef(onUnavailable);
  React.useEffect(() => { latest.current = onUnavailable; });
  const key = JSON.stringify([depot, stops]);

  // The map itself: created once.
  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!hasWebGL()) return latest.current();
    prepareMapLibre();
    const m = new MapLibreMap({ container: el, style: currentStyle(), center: DEFAULT_CENTER, zoom: 11, cooperativeGestures: true, attributionControl: { compact: true } });
    foldAttribution(m);
    m.on("load", () => {
      m.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": token("--color-primary") || "#0F6B63", "line-width": 4, "line-opacity": 0.7 }, layout: { "line-cap": "round", "line-join": "round" } });
    });
    m.on("error", () => latest.current());
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  // Depot, stops and the line between them: redrawn when the stops change, then the map frames them.
  React.useEffect(() => {
    const m = map.current;
    if (!m) return;
    const draw = () => {
      markers.current.forEach((mk) => mk.remove());
      const points = [...(depot ? [depot] : []), ...stops];
      markers.current = [
        ...(depot ? [new Marker({ element: dot("bg-foreground text-background", "D") }).setLngLat([depot.lng, depot.lat]).addTo(m)] : []),
        ...stops.map((s) => new Marker({ element: dot(s.done ? "bg-success text-background" : "bg-primary text-primary-foreground", s.label) }).setLngLat([s.lng, s.lat]).addTo(m)),
      ];
      (m.getSource("route") as GeoJSONSource | undefined)?.setData({
        type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points.map((p) => [p.lng, p.lat]) },
      });
      if (points.length > 1) {
        const bounds = new LngLatBounds();
        for (const p of points) bounds.extend([p.lng, p.lat]);
        m.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
      } else if (points[0]) m.jumpTo({ center: [points[0].lng, points[0].lat], zoom: 14 });
    };
    if (m.getSource("route")) draw();
    else m.once("load", draw); // after the "load" listener above, which adds the route source
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for depot and stops (new objects on each refresh)
  }, [key]);

  // The driver: one marker, moved in place.
  React.useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!driver) { driverMarker.current?.remove(); driverMarker.current = null; return; }
    if (!driverMarker.current) {
      const el = dot("bg-pop text-pop-foreground", "");
      el.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>';
      driverMarker.current = new Marker({ element: el }).setLngLat([driver.lng, driver.lat]).addTo(m);
    } else driverMarker.current.setLngLat([driver.lng, driver.lat]);
  }, [driver]);

  // MapLibre's own CSS makes the map element `position: relative`, so it sizes from this absolute wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={container} role="img" aria-label={label} className="lg-map size-full" />
    </div>
  );
}
