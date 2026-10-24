"use client";

import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";
import * as React from "react";
import { currentStyle, DEFAULT_CENTER, foldAttribution, hasWebGL, prepareMapLibre } from "./maplibre";

export type MapPlace = { id: string; name: string; kind: "depot" | "site"; assets: number; location: { lat: number; lng: number } };

/**
 * Every depot and site with a pin, each marker a button (name + pieces there) that opens the place. Framed on all of
 * them. The list next to it stays the accessible equivalent. Loaded on demand.
 */
export default function PlacesMap({ places, label, markerLabel, onOpen, onUnavailable }: {
  places: MapPlace[];
  label: string;
  /** Accessible name of a marker, e.g. "Dépôt Ben Arous, 3 pièces". */
  markerLabel: (p: MapPlace) => string;
  onOpen: (id: string) => void;
  onUnavailable: () => void;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const latest = React.useRef({ markerLabel, onOpen, onUnavailable });
  React.useEffect(() => { latest.current = { markerLabel, onOpen, onUnavailable }; });

  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!hasWebGL()) return latest.current.onUnavailable();
    prepareMapLibre();
    const m = new MapLibreMap({ container: el, style: currentStyle(), center: DEFAULT_CENTER, zoom: 10, attributionControl: { compact: true } });
    foldAttribution(m);
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");

    const markers = places.map((p) => {
      // Depots in the primary colour, sites in the accent colour; the icon shape and the label say it too.
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", latest.current.markerLabel(p));
      b.className = `flex min-h-11 items-center gap-1.5 rounded-pill border-2 border-background px-3 text-sm font-semibold shadow-md ${
        p.kind === "depot" ? "bg-primary text-primary-foreground" : "bg-pop text-pop-foreground"
      }`;
      b.innerHTML = `<span aria-hidden="true">${p.kind === "depot" ? "▣" : "●"}</span><span class="max-w-[10rem] truncate">${escapeHtml(p.name)}</span><span aria-hidden="true" class="tabular opacity-90">${p.assets}</span>`;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        latest.current.onOpen(p.id);
      });
      return new Marker({ element: b, anchor: "bottom" }).setLngLat([p.location.lng, p.location.lat]).addTo(m);
    });

    if (places.length === 1) m.jumpTo({ center: [places[0].location.lng, places[0].location.lat], zoom: 14 });
    else if (places.length > 1) {
      const bounds = new LngLatBounds();
      for (const p of places) bounds.extend([p.location.lng, p.location.lat]);
      m.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 0 });
    }
    return () => {
      markers.forEach((mk) => mk.remove());
      m.remove();
    };
  }, [places]);

  // MapLibre's own CSS makes the map element `position: relative`, so it sizes from this absolute wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={container} role="region" aria-label={label} className="lg-map size-full" />
    </div>
  );
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
