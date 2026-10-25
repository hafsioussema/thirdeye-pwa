"use client";

import { LngLatBounds, Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import * as React from "react";
import { currentStyle, foldAttribution, hasWebGL, prepareMapLibre } from "./maplibre";

/** A labelled dot: "1", "2"... for scans (1 = most recent, `strong`), an icon for a place. */
export type MapPoint = { label: string; lat: number; lng: number; strong?: boolean };

/**
 * A still picture of a map with a few points (where a piece was scanned, where a place is). Not interactive, so it never
 * traps the page scroll on phones; the page keeps the details and links next to it. Loaded on demand.
 */
export default function PointsMap({ points, label, onUnavailable }: { points: MapPoint[]; label: string; onUnavailable: () => void }) {
  const container = React.useRef<HTMLDivElement>(null);
  const latest = React.useRef(onUnavailable);
  React.useEffect(() => { latest.current = onUnavailable; });

  React.useEffect(() => {
    const el = container.current;
    if (!el || points.length === 0) return;
    if (!hasWebGL()) return latest.current();
    prepareMapLibre();
    const m = new MapLibreMap({ container: el, style: currentStyle(), center: [points[0].lng, points[0].lat], zoom: 15, interactive: false, attributionControl: { compact: true } });
    foldAttribution(m);
    // Drawn oldest first so the most recent (first in the list) ends up on top.
    const markers = [...points].reverse().map((p) => {
      const dot = document.createElement("span");
      dot.className = `grid size-7 place-items-center rounded-pill border-2 border-background text-xs font-bold shadow ${p.strong ? "bg-pop text-pop-foreground" : "bg-primary text-primary-foreground"}`;
      dot.textContent = p.label;
      return new Marker({ element: dot }).setLngLat([p.lng, p.lat]).addTo(m);
    });
    if (points.length > 1) {
      const bounds = new LngLatBounds();
      for (const p of points) bounds.extend([p.lng, p.lat]);
      m.fitBounds(bounds, { padding: 40, maxZoom: 16, duration: 0 });
    }
    return () => {
      markers.forEach((mk) => mk.remove());
      m.remove();
    };
  }, [points]);

  // MapLibre's own CSS makes the map element `position: relative`, so it sizes from this absolute wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={container} role="img" aria-label={label} className="lg-map size-full" />
    </div>
  );
}
