// Team map data, shared by the server page and the client map (no server-only imports here).
import { isWorkDay } from './attendance';
import type { CatalogStore } from '../stores/schemas';
import { inside } from './outline';
import type { FloorSpot, TeamMember } from './schemas';

/** OpenFreeMap: free vector tiles from OpenStreetMap, no API key. Swap these URLs to change provider (README 6.4). */
export const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  // "fiord" (blue-grey) rather than "dark" (near black), which made streets and places hard to read.
  dark: 'https://tiles.openfreemap.org/styles/fiord',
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
  /**
   * The current (planned or active) assignments' places in the store, e.g. "Aisle 7": the stands of the store plan, with
   * the spot the PM gave each on the plan and an assignment to change it through.
   */
  places: { id: string; place: string | null; spot: FloorSpot | null }[];
  /**
   * Nobody can work here that day although the store is staffed: nobody is planned between two periods (a gap), or
   * only accounts HR deactivated are. The PM finds cover from the map.
   */
  uncovered: boolean;
  /** The store in the shared catalog, when it is there: its id, whether the caller added it, its stands made from templates and its 3D scan. */
  catalog?: { id: string; mine: boolean; stands: CatalogStore['stands']; scan: CatalogStore['scan'] } | null;
};

/**
 * Works on that day: a current assignment (planned or active) whose period covers it, unless the promoter reported
 * they cannot come that day (the stand then needs cover). Days are "YYYY-MM-DD".
 */
export const worksOn = (m: TeamMember, day: string) =>
  (m.status === 'active' || m.status === 'planned') && m.startsAt <= day && m.endsAt >= day && isWorkDay(m, day) && !m.absentDays?.includes(day);

/** Same stand whatever the spelling ("Aisle 7", " aisle 7"); "" for promoters with no place given. */
export const standKey = (place: string | null | undefined) => (place ?? '').trim().toLowerCase();

/** Store identity: same name and same pin (about 1 m). Shared by assignments and the store catalog. */
export const storeKeyOf = (name: string, location: { lat: number; lng: number }) =>
  `${name.toLowerCase()}|${location.lat.toFixed(5)}|${location.lng.toFixed(5)}`;

/** Store identity on the map of an assignment, or null without a pin. */
export const storeKey = (m: TeamMember) => (m.location ? storeKeyOf(m.storeName ?? m.place ?? '', m.location) : null);

/**
 * Who works where on `day`, grouped by store, stores that need cover first (also the order of the list next to the
 * map), then the busiest. A store with nobody that day is listed only when it is a gap: someone worked there before
 * and someone is planned after (a campaign that has not started or is over is not a gap).
 * People working that day without a pin are returned apart so the list can still show them.
 */
export function storesOnDay(members: TeamMember[], day: string, catalog: CatalogStore[] = []): { stores: MapStore[]; unpinned: TeamMember[] } {
  const byKey = new Map<string, MapStore>();
  const before = new Set<string>();
  const after = new Set<string>();
  // Stores where some mission works that week day: a day all its missions take off (Monday to Friday offers on a
  // Saturday) is the campaign's rest day, not a gap.
  const opensThatDay = new Set<string>();
  const unpinned: TeamMember[] = [];
  for (const m of members) {
    const key = storeKey(m);
    const working = worksOn(m, day);
    if (working && (!key || !m.location)) unpinned.push(m);
    if (!key || !m.location || m.status === 'cancelled') continue;
    const store = byKey.get(key) ?? { key, name: m.storeName ?? m.place ?? '', lat: m.location.lat, lng: m.location.lng, footprint: null, members: [], places: [], uncovered: false };
    store.footprint ??= m.footprint;
    byKey.set(key, store);
    if (m.status === 'active' || m.status === 'planned') store.places.push({ id: m.id, place: m.place, spot: m.floorSpot });
    if (isWorkDay(m, day)) opensThatDay.add(key);
    if (working) store.members.push(m);
    else if (m.absentDays?.includes(day) && m.startsAt <= day && m.endsAt >= day && m.status !== 'finished' && m.status !== 'ended') {
      // Reported absent that day: the stand is staffed around it, so it is a gap to cover.
      before.add(key);
      after.add(key);
    } else if (m.startsAt < day) before.add(key);
    else if (m.startsAt > day) after.add(key);
  }
  const stores = [...byKey.values()].filter((s) => s.members.length || (before.has(s.key) && after.has(s.key) && opensThatDay.has(s.key)));
  for (const s of stores) {
    s.members.sort((a, b) => a.promoter.name.localeCompare(b.promoter.name));
    s.uncovered = !s.members.some((m) => m.promoter.isActive);
  }
  stores.sort((a, b) => Number(b.uncovered) - Number(a.uncovered) || b.members.length - a.members.length || a.name.localeCompare(b.name));
  // The shared catalog: stores the team works at get their catalog entry; the others follow, by name, with nobody.
  const shown = new Map(stores.map((st) => [st.key, st]));
  const extra: MapStore[] = [];
  for (const c of catalog) {
    const entry = { id: c.id, mine: c.mine, stands: c.stands, scan: c.scan };
    const known = shown.get(c.key) ?? byKey.get(c.key);
    if (known) {
      known.catalog = entry;
      known.footprint ??= c.footprint;
      if (!shown.has(c.key) && !known.members.length) extra.push({ ...known, uncovered: false }); // out of the day's list
      continue;
    }
    extra.push({ key: c.key, name: c.name, lat: c.location.lat, lng: c.location.lng, footprint: c.footprint, members: [], places: [], uncovered: false, catalog: entry });
  }
  extra.sort((a, b) => a.name.localeCompare(b.name));
  return { stores: [...stores, ...extra], unpinned };
}

/** Straight-line distance in km between two points (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Two pins this close (metres) are the same store, whatever its name. */
export const SAME_PLACE_M = 30;

type PlaceLike = { location: { lat: number; lng: number }; footprint?: [number, number][] | null };

/**
 * The same store under another name: one pin inside the other's building, or both pins within SAME_PLACE_M.
 * OpenStreetMap often names a store twice (the shop and its building, "Géant" and "Géant Tunis City").
 */
export function samePlace(a: PlaceLike, b: PlaceLike): boolean {
  if (a.footprint?.length && inside(a.footprint, [b.location.lng, b.location.lat])) return true;
  if (b.footprint?.length && inside(b.footprint, [a.location.lng, a.location.lat])) return true;
  return distanceKm(a.location, b.location) * 1000 <= SAME_PLACE_M;
}

/** The next `MAP_DAYS` days from `today`, as "YYYY-MM-DD". */
export function nextDays(today: string, count = MAP_DAYS): string[] {
  const start = new Date(`${today}T00:00:00Z`).getTime();
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

/** A store the PM can put a promoter in, with its stands (for "Add promoter"). */
export type KnownStore = { key: string; name: string; location: { lat: number; lng: number }; footprint: [number, number][] | null; stands: string[] };

/**
 * Every store the PM knows: the shared catalog and the stores of their own team (pinned assignments), once each, by
 * name. Its stands: the catalog's stands made from models, then the places of current assignments there, once each
 * whatever their spelling. Picking one gives an assignment the exact store, pin and stand name, so the promoter lands
 * on that stand of the Team map.
 */
export function knownStores(members: TeamMember[], catalog: CatalogStore[] = []): KnownStore[] {
  const byKey = new Map<string, KnownStore>();
  const addStand = (s: KnownStore, place: string | null | undefined) => {
    const p = place?.trim();
    if (p && !s.stands.some((x) => standKey(x) === standKey(p))) s.stands.push(p);
  };
  for (const c of catalog) {
    const s: KnownStore = { key: c.key, name: c.name, location: c.location, footprint: c.footprint, stands: [] };
    for (const st of c.stands) addStand(s, st.name);
    byKey.set(c.key, s);
  }
  for (const m of members) {
    const key = storeKey(m);
    if (!key || !m.location || m.status === 'cancelled') continue;
    const s = byKey.get(key) ?? { key, name: m.storeName ?? m.place ?? '', location: m.location, footprint: m.footprint, stands: [] };
    s.footprint ??= m.footprint;
    byKey.set(key, s);
    if (m.status === 'planned' || m.status === 'active') addStand(s, m.place);
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}
