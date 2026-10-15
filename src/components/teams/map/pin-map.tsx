"use client";

import { Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./store-map.css";
import * as React from "react";
import { DEFAULT_CENTER } from "@/lib/teams/map";
import { currentStyle, hasWebGL, prepareMapLibre } from "./maplibre";

export type Pin = { lat: number; lng: number };

const round = (n: number) => Math.round(n * 1e6) / 1e6; // about 10 cm, plenty for a stand

/** Flat map to drop the stand's pin: tap to place it, tap elsewhere to move it. Loaded only when the PM asks for it. */
export function PinMap({ value, onChange, label, onUnavailable }: { value: Pin | null; onChange: (pin: Pin) => void; label: string; onUnavailable: () => void }) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const marker = React.useRef<Marker | null>(null);
  const latest = React.useRef({ value, onChange, onUnavailable });
  React.useEffect(() => {
    latest.current = { value, onChange, onUnavailable };
  });

  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!hasWebGL()) {
      latest.current.onUnavailable();
      return;
    }
    prepareMapLibre();
    const start = latest.current.value;
    const m = new MapLibreMap({
      container: el,
      style: currentStyle(),
      center: start ? [start.lng, start.lat] : DEFAULT_CENTER,
      zoom: start ? 15 : 11,
      attributionControl: { compact: true },
    });
    map.current = m;
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    m.on("click", (e) => latest.current.onChange({ lat: round(e.lngLat.lat), lng: round(e.lngLat.lng) }));
    m.on("error", (e) => console.warn("Pin map:", e.error?.message ?? e));
    return () => {
      marker.current?.remove();
      marker.current = null;
      m.remove();
      map.current = null;
    };
  }, []);

  React.useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    marker.current ??= new Marker({ color: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() });
    marker.current.setLngLat([value.lng, value.lat]).addTo(m);
  }, [value]);

  return (
    <div className="absolute inset-0">
      <div ref={container} role="region" aria-label={label} className="te-map size-full" />
    </div>
  );
}
