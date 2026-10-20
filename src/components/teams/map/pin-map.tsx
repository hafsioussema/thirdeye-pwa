"use client";

import { type GeoJSONSource, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./store-map.css";
import * as React from "react";
import { DEFAULT_CENTER } from "@/lib/teams/map";
import { centreOf, outlineFrom, type Ring } from "@/lib/teams/outline";
import { currentStyle, foldAttribution, hasWebGL, prepareMapLibre } from "./maplibre";

/** The stand's pin, plus the store building's real outline when the PM tapped a building. */
export type Pin = { lat: number; lng: number; footprint?: Ring };

const round = (n: number) => Math.round(n * 1e6) / 1e6; // about 10 cm, plenty for a stand

const emptyOutline: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const outlineData = (ring?: Ring): GeoJSON.FeatureCollection =>
  ring ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }] } : emptyOutline;

/**
 * Flat map to place the store. Tapping a building (buildings show from about street zoom) takes its real outline from
 * OpenStreetMap and pins its centre, so the Team map draws that very building in 3D; tapping elsewhere just drops a pin.
 * Loaded only when the PM asks for it.
 */
export function PinMap({ value, onChange, label, onUnavailable, focus }: {
  value: Pin | null;
  onChange: (pin: Pin) => void;
  label: string;
  onUnavailable: () => void;
  /** Fly there (a place found by name), close enough to tap its building. */
  focus?: { lat: number; lng: number } | null;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<MapLibreMap | null>(null);
  const marker = React.useRef<Marker | null>(null);
  const [ready, setReady] = React.useState(false);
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
      zoom: start ? 17 : 11,
      attributionControl: { compact: true },
    });
    map.current = m;
    foldAttribution(m);
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      m.addSource("te-pick", { type: "geojson", data: outlineData(latest.current.value?.footprint) });
      m.addLayer({ id: "te-pick-fill", type: "fill", source: "te-pick", paint: { "fill-color": accent, "fill-opacity": 0.35 } });
      m.addLayer({ id: "te-pick-line", type: "line", source: "te-pick", paint: { "line-color": accent, "line-width": 3 } });
      setReady(true);
    });
    m.on("click", (e) => {
      const building = m.queryRenderedFeatures(e.point).find((f) => f.sourceLayer === "building");
      const footprint = building ? outlineFrom(building.geometry) : null;
      if (footprint) latest.current.onChange({ ...centreOf(footprint), footprint });
      else latest.current.onChange({ lat: round(e.lngLat.lat), lng: round(e.lngLat.lng) });
    });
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
    if (!m || !focus) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    m.flyTo({ center: [focus.lng, focus.lat], zoom: 17.5, duration: still ? 0 : 1200 });
  }, [focus]);

  React.useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (ready) (m.getSource("te-pick") as GeoJSONSource | undefined)?.setData(outlineData(value?.footprint));
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    marker.current ??= new Marker({ color: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() });
    marker.current.setLngLat([value.lng, value.lat]).addTo(m);
  }, [value, ready]);

  return (
    <div className="absolute inset-0">
      <div ref={container} role="region" aria-label={label} className="te-map size-full" />
    </div>
  );
}
