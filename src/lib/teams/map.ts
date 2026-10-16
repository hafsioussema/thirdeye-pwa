// Team map data, shared by the server page and the client map (no server-only imports here).
import type { TeamMember } from './schemas';

/** OpenFreeMap: free vector tiles from OpenStreetMap, no API key. Swap these URLs to change provider (README 6.4). */
export const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

/**
 * Satellite imagery for the Map / Satellite switch: Esri World Imagery, usable without a key for development and demos.
 * Production needs an ArcGIS Location Platform key (free tier) or another provider (MapTiler Satellite): change it here.
 * Google's satellite tiles can't be used outside Google's own SDKs without a Google Maps Platform contract.
 */
export const SATELLITE = {
  tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
  tileSize: 256,
  maxzoom: 19,
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
} as const;

/** Tunis, used when the team has no pinned stand yet. [lng, lat] as MapLibre expects. */
export const DEFAULT_CENTER: [number, number] = [10.1815, 36.8065];

/** How far ahead the day selector of the Team map goes. */
export const MAP_DAYS = 7;

export type MapStore = {
  key: string;
  name: string;
  lat: number;
  lng: number;
  /** The real building's outline, when the pin was dropped on it; otherwise a generic hypermarket is drawn. */
  footprint: [number, number][] | null;
  /** Promoters working at this store on the chosen day. */
  members: TeamMember[];
};

/** Works on that day: a current assignment (planned or active) whose period covers it. Days are "YYYY-MM-DD". */
export const worksOn = (m: TeamMember, day: string) =>
  (m.status === 'active' || m.status === 'planned') && m.startsAt <= day && m.endsAt >= day;

/** Store identity on the map: same name and same pin (about 1 m). */
export const storeKey = (m: TeamMember) =>
  m.location ? `${(m.storeName ?? m.place ?? '').toLowerCase()}|${m.location.lat.toFixed(5)}|${m.location.lng.toFixed(5)}` : null;

/**
 * Who works where on `day`, grouped by store, busiest store first (also the order of the list next to the map).
 * People working that day without a pin are returned apart so the list can still show them.
 */
export function storesOnDay(members: TeamMember[], day: string): { stores: MapStore[]; unpinned: TeamMember[] } {
  const byKey = new Map<string, MapStore>();
  const unpinned: TeamMember[] = [];
  for (const m of members) {
    if (!worksOn(m, day)) continue;
    const key = storeKey(m);
    if (!key || !m.location) {
      unpinned.push(m);
      continue;
    }
    const store = byKey.get(key) ?? { key, name: m.storeName ?? m.place ?? '', lat: m.location.lat, lng: m.location.lng, footprint: null, members: [] };
    store.footprint ??= m.footprint;
    store.members.push(m);
    byKey.set(key, store);
  }
  const stores = [...byKey.values()];
  for (const s of stores) s.members.sort((a, b) => a.promoter.name.localeCompare(b.promoter.name));
  stores.sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
  return { stores, unpinned };
}

/** The next `MAP_DAYS` days from `today`, as "YYYY-MM-DD". */
export function nextDays(today: string, count = MAP_DAYS): string[] {
  const start = new Date(`${today}T00:00:00Z`).getTime();
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}
