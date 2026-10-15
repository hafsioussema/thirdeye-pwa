import { getVersion, setWorkerUrl } from "maplibre-gl";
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

export const hasWebGL = () => {
  const canvas = document.createElement("canvas");
  return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
};
