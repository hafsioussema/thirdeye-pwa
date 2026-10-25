import { getVersion, setWorkerUrl, type Map as MapLibreMap } from "maplibre-gl";

// Map helpers of the logistics module. Same engine, worker file and tiles as the rest of the app (maplibre-gl, served
// from public/vendor/maplibre-gl-<version>/, OpenFreeMap styles without a key), kept here so this module stays
// independent of the Project Manager module.

const STYLES = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/fiord" } as const;

/** Tunis, [lng, lat]: where an empty map opens. */
export const DEFAULT_CENTER: [number, number] = [10.1815, 36.8065];

let prepared = false;
/** Call before creating a map: MapLibre's worker is served as-is from public/vendor (bundling breaks it). */
export function prepareMapLibre() {
  if (prepared) return;
  setWorkerUrl(`/vendor/maplibre-gl-${getVersion()}/maplibre-gl-worker.mjs`);
  prepared = true;
}

/** Style for the theme on <html> when the map opens (next-themes sets the `dark` class). */
export const currentStyle = () => STYLES[document.documentElement.classList.contains("dark") ? "dark" : "light"];

export const hasWebGL = () => {
  const canvas = document.createElement("canvas");
  return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
};

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The credits (© OpenStreetMap, OpenFreeMap) stay reachable: shown at first, folded into the "i" button after 5 s. */
export function foldAttribution(map: MapLibreMap) {
  const timer = window.setTimeout(() => map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"), 5000);
  map.once("remove", () => window.clearTimeout(timer));
}

/** A CSS colour token's current value (markers are drawn outside Tailwind). */
export const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
