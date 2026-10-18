import { getVersion, setWorkerUrl, type Map as MapLibreMap } from "maplibre-gl";
import { MAP_STYLES } from "@/lib/teams/map";

let prepared = false;

/**
 * Call before creating a map. MapLibre's worker imports a sibling file, which bundling breaks, so it is served as-is from
 * public/vendor (copied from node_modules; vendor.test.ts checks it matches the installed version).
 */
export function prepareMapLibre() {
  if (prepared) return;
  setWorkerUrl(`/vendor/maplibre-gl-${getVersion()}/maplibre-gl-worker.mjs`);
  prepared = true;
}

/** Map style for the theme currently on <html> (next-themes sets the `dark` class). */
export const currentStyle = () => MAP_STYLES[document.documentElement.classList.contains("dark") ? "dark" : "light"];

/**
 * The map credits (OpenStreetMap, OpenFreeMap, Esri) must stay reachable, so they are never removed: they show when the
 * map opens, then fold into the "i" button after a few seconds (or the first drag, MapLibre's own compact behaviour).
 */
export function foldAttribution(map: MapLibreMap) {
  const fold = () => map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  const timer = window.setTimeout(fold, 5_000);
  map.once("remove", () => window.clearTimeout(timer));
}

export const hasWebGL = () => {
  const canvas = document.createElement("canvas");
  return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
};
