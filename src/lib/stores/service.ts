// The shared store catalog: real stores any Project Manager adds from the map, and their optional 3D scan.
import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { samePlace, standKey, storeKeyOf } from '../teams/map';
import { renameStandPlace } from '../teams/service';
import { centreOf, outlineFrom } from '../teams/outline';
import { Store, type StoreDoc } from '@/models/CatalogStore';
import type { CatalogStore, Place, ScanTransform, StandTemplate } from './schemas';

/** The catalog, by name. Every PM sees every store (teams and visits stay private). */
export async function listStores(pm: Principal): Promise<CatalogStore[]> {
  const rows = await Store.find({}).sort({ name: 1 }).limit(500).lean();
  return rows.map((r) => toStore(r, pm));
}

function toStore(r: StoreDoc, pm: Principal): CatalogStore {
  return {
    id: String(r._id),
    key: r.key,
    name: r.name,
    location: { lat: r.location.lat, lng: r.location.lng },
    footprint: r.footprint?.length ? r.footprint.map(([lng, lat]) => [lng, lat] as [number, number]) : null,
    address: r.address ?? null,
    mine: String(r.createdBy) === pm.id,
    stands: (r.stands ?? []).map((st) => ({
      id: String(st._id),
      key: st.key,
      name: st.name,
      template: st.template,
      tagline: st.tagline ?? null,
      primary: st.primary,
      accent: st.accent,
      logoUrl: st.logoUrl ?? null,
      spot: st.spot ? { x: st.spot.x, y: st.spot.y } : null,
    })),
    scan: r.scan
      ? {
          url: r.scan.url,
          format: r.scan.format,
          size: r.scan.size,
          uploadedAt: r.scan.uploadedAt.toISOString(),
          transform: { up: r.scan.transform?.up ?? 'y', yaw: r.scan.transform?.yaw ?? 0, scale: r.scan.transform?.scale ?? 1, x: r.scan.transform?.x ?? 0, y: r.scan.transform?.y ?? 0, z: r.scan.transform?.z ?? 0 },
          spots: (r.scanSpots ?? []).map((s) => ({ key: s.key, x: s.x, z: s.z, yaw: s.yaw })),
        }
      : null,
  };
}

/** Adds a real store to the catalog. The same store (name and pin) twice is a 409 with the existing one's id. */
export async function createStore(
  pm: Principal,
  b: { name: string; location: { lat: number; lng: number }; footprint?: [number, number][]; address?: string; osm?: { type: 'node' | 'way' | 'relation'; id: number } },
) {
  const key = storeKeyOf(b.name, b.location);
  // The same place under any name (see samePlace): only stores around the pin can be it, the biggest buildings included.
  const { lat, lng } = b.location;
  const around = await Store.find(
    { 'location.lat': { $gte: lat - NEAR_DEG, $lte: lat + NEAR_DEG }, 'location.lng': { $gte: lng - NEAR_DEG, $lte: lng + NEAR_DEG } },
    { key: 1, name: 1, location: 1, footprint: 1 },
  ).lean();
  const existing = around.find((s) => s.key === key || samePlace(s, b));
  if (existing) throw alreadyThere(existing);
  try {
    const row = await Store.create({ key, name: b.name, location: b.location, footprint: b.footprint, address: b.address, osmType: b.osm?.type, osmId: b.osm?.id, createdBy: pm.id });
    audit('store.created', { actorId: pm.id, storeId: String(row._id) });
    return toStore(row.toObject(), pm);
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw alreadyThere({ key, name: b.name });
    throw e;
  }
}

const NEAR_DEG = 0.01; // about 1 km

/** 409 naming the store already in the catalog, so the map can show it instead. */
const alreadyThere = (s: { key: string; name: string }) =>
  new HttpError(409, 'Store already in the catalog', 'STORE_EXISTS', { store: { key: s.key, name: s.name } });

/** Only who added a store can remove it (404 for everyone else: it is not theirs to remove). */
export async function deleteStore(pm: Principal, id: string) {
  const row = await Store.findOne({ $and: [{ _id: id }, { createdBy: new Types.ObjectId(pm.id) }] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  await Store.deleteOne({ _id: id });
  if (row.scan) await removeScanFile(row.scan.url);
  for (const st of row.stands ?? []) if (st.logoUrl) await removeScanFile(st.logoUrl);
  audit('store.deleted', { actorId: pm.id, storeId: id });
}

// ---- Searching real stores (OpenStreetMap, Nominatim) ----

type NominatimItem = {
  osm_type: 'node' | 'way' | 'relation';
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  category?: string;
  type?: string;
  geojson?: GeoJSON.Geometry;
};

const SHOP_BUILDINGS = new Set(['retail', 'supermarket', 'commercial']);

/**
 * Real places matching a name, shops and markets first, with the building outline when OpenStreetMap has one.
 * Nominatim's usage policy: an identifying User-Agent, searches on demand only (no type-ahead), and its attribution
 * shown with the results. Our rate limit keeps well under its one request a second.
 */
export async function searchStores(q: { q: string; lat?: number; lng?: number }): Promise<Place[]> {
  const params = new URLSearchParams({ q: q.q, format: 'jsonv2', limit: '12', polygon_geojson: '1', polygon_threshold: '0.00002' });
  if (q.lat !== undefined && q.lng !== undefined) {
    params.set('viewbox', `${q.lng - 0.6},${q.lat + 0.6},${q.lng + 0.6},${q.lat - 0.6}`); // nearby first, not only nearby
  }
  let items: NominatimItem[];
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { 'User-Agent': 'ThirdEye-PWA/1.0 (school project; team map store search)', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    items = (await res.json()) as NominatimItem[];
  } catch {
    throw new HttpError(502, 'Store search is unavailable right now', 'SEARCH_UNAVAILABLE');
  }
  const places = items.map((i): Place => {
    const footprint = i.geojson ? outlineFrom(i.geojson) : null;
    const name = (i.name || i.display_name.split(',')[0]).trim().slice(0, 80);
    const rest = i.display_name.split(',').slice(1).join(',').trim();
    return {
      name,
      address: rest ? rest.slice(0, 200) : null,
      kind: i.type ?? i.category ?? 'place',
      location: footprint ? centreOf(footprint) : { lat: Number(Number(i.lat).toFixed(6)), lng: Number(Number(i.lon).toFixed(6)) },
      footprint,
      osm: { type: i.osm_type, id: i.osm_id },
      shop: i.category === 'shop' || (i.category === 'amenity' && i.type === 'marketplace') || (i.category === 'building' && SHOP_BUILDINGS.has(i.type ?? '')),
    };
  });
  return places.sort((a, b) => Number(b.shop) - Number(a.shop));
}

// ---- 3D scans ----

/** Where scan files go: Vercel Blob when its token is set; the local disk in development; nowhere otherwise. */
export function scanMode(): 'blob' | 'local' | null {
  const e = env();
  if (e.blobToken) return 'blob';
  return e.isProd ? null : 'local';
}

/** Local scans (development only): `.data/scans/<store id>/<file>`, served by the store's scan file route. */
export const LOCAL_SCAN_PATH = /^\/api\/stores\/([a-f\d]{24})\/scan\/file\/([\w.-]{1,120})$/i;
export const SCAN_FILE = /^[\w-]{1,80}\.(spz|ply|splat|ksplat|glb)$/i;
/** A stand's logo: "logo-<anything>.png|jpg|jpeg|webp". */
export const LOGO_FILE = /^logo-[\w-]{1,70}\.(png|jpe?g|webp)$/i;

/** The store must exist (any PM may scan any store of the catalog). */
async function storeOr404(id: string) {
  const row = await Store.findById(id).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  return row;
}

/** Checks a Vercel Blob upload request: only into this store's folder, only scan files or stand logos. */
export async function checkScanUpload(id: string, pathname: string): Promise<'scan' | 'logo'> {
  await storeOr404(id);
  const file = pathname.split('/').pop() ?? '';
  const kind = SCAN_FILE.test(file) ? 'scan' : LOGO_FILE.test(file) ? 'logo' : null;
  if (!pathname.startsWith(`stores/${id}/`) || !kind) throw new HttpError(400, 'pathname: must be stores/<id>/<name>.<spz|ply|splat|ksplat|glb> or stores/<id>/logo-<name>.<png|jpg|webp>');
  return kind;
}

/** A file this store owns: in its Vercel Blob folder, or its local folder in development. */
function ownFile(id: string, raw: string) {
  const url = new URL(raw);
  const mode = scanMode();
  const blob = mode === 'blob' && url.protocol === 'https:' && url.hostname.endsWith('.public.blob.vercel-storage.com') && url.pathname.startsWith(`/stores/${id}/`);
  const local = mode === 'local' && LOCAL_SCAN_PATH.exec(url.pathname)?.[1] === id;
  return { blob, local, name: url.pathname.split('/').pop() ?? '' };
}

/** Attaches an uploaded file as the store's scan (replacing the previous one, whose file is removed). */
export async function attachScan(pm: Principal, id: string, b: { url: string; format: 'spz' | 'ply' | 'splat' | 'ksplat' | 'glb'; size: number }) {
  const row = await storeOr404(id);
  const own = ownFile(id, b.url);
  if ((!own.blob && !own.local) || LOGO_FILE.test(own.name)) throw new HttpError(400, "url: must be this store's uploaded scan");
  if (row.scan && row.scan.url !== b.url) await removeScanFile(row.scan.url);
  const transform: ScanTransform = { up: 'y', yaw: 0, scale: 1, x: 0, y: 0, z: 0 };
  await Store.updateOne({ _id: id }, { $set: { scan: { url: b.url, format: b.format, size: b.size, uploadedAt: new Date(), uploadedBy: pm.id, transform }, scanSpots: [] } });
  audit('store.scan_attached', { actorId: pm.id, storeId: id, format: b.format, size: b.size });
  return toStore((await Store.findById(id).lean())!, pm);
}

/** How the scan sits (alignment) and where the stands are inside it. */
export async function updateScanSettings(pm: Principal, id: string, b: { transform?: ScanTransform; spots?: { key: string; x: number; z: number; yaw: number }[] }) {
  const row = await storeOr404(id);
  if (!row.scan) throw new HttpError(409, 'This store has no scan yet');
  const set: Record<string, unknown> = {};
  if (b.transform) set['scan.transform'] = b.transform;
  if (b.spots) set.scanSpots = b.spots;
  if (Object.keys(set).length) await Store.updateOne({ _id: id }, { $set: set });
  audit('store.scan_updated', { actorId: pm.id, storeId: id, transform: Boolean(b.transform), spots: b.spots?.length });
  return toStore((await Store.findById(id).lean())!, pm);
}

/** Removes the scan (who uploaded it or who added the store); the store goes back to the drawn one. */
export async function removeScan(pm: Principal, id: string) {
  const row = await storeOr404(id);
  if (!row.scan) throw new HttpError(404, 'Not Found');
  if (String(row.scan.uploadedBy) !== pm.id && String(row.createdBy) !== pm.id) throw new HttpError(404, 'Not Found');
  await Store.updateOne({ _id: id }, { $unset: { scan: 1 }, $set: { scanSpots: [] } });
  await removeScanFile(row.scan.url);
  audit('store.scan_removed', { actorId: pm.id, storeId: id });
  return toStore((await Store.findById(id).lean())!, pm);
}

/** Best effort: a file that can't be removed only wastes space. */
async function removeScanFile(url: string) {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('.public.blob.vercel-storage.com') && env().blobToken) {
      const { del } = await import('@vercel/blob');
      await del(url, { token: env().blobToken });
    } else if (LOCAL_SCAN_PATH.test(u.pathname) && !env().isProd) {
      const [, sid, name] = LOCAL_SCAN_PATH.exec(u.pathname)!;
      const { rm } = await import('node:fs/promises');
      const { join } = await import('node:path');
      await rm(join(process.cwd(), '.data', 'scans', sid, name), { force: true });
    }
  } catch (e) {
    console.warn('Scan file not removed:', (e as Error).message);
  }
}

// ---- Stands from templates ----

type StandInput = { name: string; template: StandTemplate; tagline?: string; primary: string; accent: string; spot?: { x: number; y: number } };

/** Adds a stand from a template. A second stand with the same name (any spelling) is a 409. Any PM (shared catalog). */
export async function addStand(pm: Principal, id: string, b: StandInput) {
  const row = await storeOr404(id);
  const key = standKey(b.name);
  if ((row.stands ?? []).some((st) => st.key === key)) throw new HttpError(409, 'A stand with this name is already in the store', 'STAND_EXISTS');
  const res = await Store.updateOne({ $and: [{ _id: id }, { 'stands.key': { $ne: key } }] }, { $push: { stands: { key, ...b } } });
  if (!res.modifiedCount) throw new HttpError(409, 'A stand with this name is already in the store', 'STAND_EXISTS');
  audit('store.stand_added', { actorId: pm.id, storeId: id, template: b.template });
  return toStore((await Store.findById(id).lean())!, pm);
}

/** Changes a stand: name (its spot in the scan follows), template, tagline, colours, logo, place on the plan. */
export async function updateStand(
  pm: Principal,
  id: string,
  standId: string,
  b: Partial<Omit<StandInput, 'tagline' | 'spot'>> & { tagline?: string | null; logoUrl?: string | null; spot?: { x: number; y: number } | null },
) {
  const row = await storeOr404(id);
  const stand = (row.stands ?? []).find((st) => String(st._id) === standId);
  if (!stand) throw new HttpError(404, 'Not Found');
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (b.name !== undefined) {
    const key = standKey(b.name);
    if (key !== stand.key && row.stands.some((st) => st.key === key)) throw new HttpError(409, 'A stand with this name is already in the store', 'STAND_EXISTS');
    set['stands.$.name'] = b.name;
    set['stands.$.key'] = key;
    if (key !== stand.key) set.scanSpots = (row.scanSpots ?? []).map((sp) => (sp.key === stand.key ? { ...sp, key } : sp));
  }
  if (b.template !== undefined) set['stands.$.template'] = b.template;
  if (b.primary !== undefined) set['stands.$.primary'] = b.primary;
  if (b.accent !== undefined) set['stands.$.accent'] = b.accent;
  if (b.tagline === null) unset['stands.$.tagline'] = 1;
  else if (b.tagline !== undefined) set['stands.$.tagline'] = b.tagline;
  if (b.spot === null) unset['stands.$.spot'] = 1;
  else if (b.spot !== undefined) set['stands.$.spot'] = b.spot;
  if (b.logoUrl === null) unset['stands.$.logoUrl'] = 1;
  else if (b.logoUrl !== undefined) {
    const own = ownFile(id, b.logoUrl);
    if ((!own.blob && !own.local) || !LOGO_FILE.test(own.name)) throw new HttpError(400, "logoUrl: must be a logo uploaded to this store's folder");
    set['stands.$.logoUrl'] = b.logoUrl;
  }
  await Store.updateOne({ _id: id, 'stands._id': standId }, { ...(Object.keys(set).length && { $set: set }), ...(Object.keys(unset).length && { $unset: unset }) });
  if (stand.logoUrl && b.logoUrl !== undefined && b.logoUrl !== stand.logoUrl) await removeScanFile(stand.logoUrl);
  // Renamed: the caller's promoters on it stay on it.
  if (b.name !== undefined && b.name !== stand.name) await renameStandPlace(pm, { name: row.name, location: row.location }, stand.name, b.name);
  audit('store.stand_updated', { actorId: pm.id, storeId: id, standId });
  return toStore((await Store.findById(id).lean())!, pm);
}

/** Removes a stand (its logo and its spot in the scan go too). Assignments keep their place name. */
export async function removeStand(pm: Principal, id: string, standId: string) {
  const row = await storeOr404(id);
  const stand = (row.stands ?? []).find((st) => String(st._id) === standId);
  if (!stand) throw new HttpError(404, 'Not Found');
  await Store.updateOne({ _id: id }, { $pull: { stands: { _id: stand._id }, scanSpots: { key: stand.key } } });
  if (stand.logoUrl) await removeScanFile(stand.logoUrl);
  audit('store.stand_removed', { actorId: pm.id, storeId: id, standId });
  return toStore((await Store.findById(id).lean())!, pm);
}
