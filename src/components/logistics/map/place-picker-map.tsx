"use client";

import { Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import * as React from "react";
import { currentStyle, DEFAULT_CENTER, foldAttribution, hasWebGL, prepareMapLibre, reducedMotion, token } from "./maplibre";

export type LatLng = { lat: number; lng: number };
const round = (n: number) => Math.round(n * 1e6) / 1e6; // about 10 cm

/**
 * Pick where a place is: tap the map to drop the pin, drag it to adjust. `focus` moves the view (a search result, the
 * phone's position). Without WebGL it calls `onUnavailable` and the form works without the map. Loaded on demand.
 */
export default function PlacePickerMap({ value, onChange, focus, label, onUnavailable }: {
  value: LatLng | null;
  onChange: (pin: LatLng) => void;
  focus?: LatLng | null;
  label: string;
  onUnavailable: () => void;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const marker = React.useRef<Marker | null>(null);
  const latest = React.useRef({ value, onChange, onUnavailable });
  React.useEffect(() => { latest.current = { value, onChange, onUnavailable }; });

  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!hasWebGL()) return latest.current.onUnavailable();
    prepareMapLibre();
    const start = latest.current.value;
    const m = new MapLibreMap({
      container: el,
      style: currentStyle(),
      center: start ? [start.lng, start.lat] : DEFAULT_CENTER,
      zoom: start ? 16 : 11,
      attributionControl: { compact: true },
    });
    map.current = m;
    foldAttribution(m);
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    m.on("click", (e) => latest.current.onChange({ lat: round(e.lngLat.lat), lng: round(e.lngLat.lng) }));
    m.on("error", (e) => console.warn("Place map:", e.error?.message ?? e));
    return () => {
      marker.current?.remove();
      marker.current = null;
      m.remove();
      map.current = null;
    };
  }, []);

  React.useEffect(() => {
    const m = map.current;
    if (!m || !focus) return;
    m.flyTo({ center: [focus.lng, focus.lat], zoom: 16.5, duration: reducedMotion() ? 0 : 1000 });
  }, [focus]);

  React.useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = new Marker({ color: token("--accent"), draggable: true });
      marker.current.on("dragend", () => {
        const p = marker.current!.getLngLat();
        latest.current.onChange({ lat: round(p.lat), lng: round(p.lng) });
      });
    }
    marker.current.setLngLat([value.lng, value.lat]).addTo(m);
  }, [value]);

  // MapLibre's own CSS makes the map element `position: relative`, so it sizes from this absolute wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={container} role="region" aria-label={label} className="lg-map size-full" />
    </div>
  );
}
