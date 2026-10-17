// The shared store catalog: validation for the API, response shapes for the docs, types shared with the client.
import { z } from 'zod';
import { footprint, location } from '../teams/schemas';

/** About 1 km: an outline belongs to the pinned store, not to a building across town. */
const NEAR = 0.01;

export const osmRef = z.strictObject({ type: z.enum(['node', 'way', 'relation']), id: z.number().int().positive() });

/** A real store found on the map. Who adds it comes from the session. */
export const createStoreBody = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    location,
    footprint: footprint.optional().describe("The building's outline, [lng, lat] points, drawn in 3D"),
    address: z.string().trim().min(1).max(200).optional(),
    osm: osmRef.optional().describe('The OpenStreetMap object the store was found as'),
  })
  .refine(
    (b) => !b.footprint || b.footprint.every(([lng, lat]) => Math.abs(lng - b.location.lng) < NEAR && Math.abs(lat - b.location.lat) < NEAR),
    { path: ['footprint'], message: 'must be around the location' },
  );

/** Search real stores by name, optionally near a point of the map (what the PM is looking at). */
export const searchStoresQuery = z
  .strictObject({
    q: z.string().trim().min(2).max(100),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), { message: 'lat and lng go together' });

export const SCAN_FORMATS = ['spz', 'ply', 'splat', 'ksplat', 'glb'] as const;
/** Largest scan file accepted (bytes). */
export const MAX_SCAN_BYTES = 300 * 1024 * 1024;

/** How the scan sits in the store: its up axis, a turn, a scale to metres, and an offset so the floor is at 0. */
export const scanTransform = z.strictObject({
  up: z.enum(['y', 'z', '-y']),
  yaw: z.number().min(-Math.PI * 2).max(Math.PI * 2),
  scale: z.number().min(0.01).max(100),
  x: z.number().min(-1000).max(1000),
  y: z.number().min(-100).max(100),
  z: z.number().min(-1000).max(1000),
});

/** After the file is uploaded (Vercel Blob, or the local store in development): attach it to the store. */
export const attachScanBody = z.strictObject({
  url: z.string().url().max(500),
  format: z.enum(SCAN_FORMATS),
  size: z.number().int().positive().max(MAX_SCAN_BYTES),
});

export const scanSettingsBody = z.strictObject({
  transform: scanTransform.optional(),
  spots: z
    .array(z.strictObject({ key: z.string().trim().max(120), x: z.number().min(-1000).max(1000), z: z.number().min(-1000).max(1000), yaw: z.number().min(-Math.PI * 2).max(Math.PI * 2) }))
    .max(60)
    .optional()
    .describe('Where each stand is inside the scan, by stand key'),
});

/** Vercel Blob's client-upload handshake (the body its upload() sends to our token route). */
export const blobTokenBody = z.strictObject({
  type: z.literal('blob.generate-client-token'),
  payload: z.strictObject({ pathname: z.string().min(1).max(300), multipart: z.boolean(), clientPayload: z.string().max(200).nullable() }),
});

// Response shapes (documentation only). Keep in sync with toStore / searchStores in service.ts.
export const storeResponse = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  location: z.object({ lat: z.number(), lng: z.number() }),
  footprint: z.array(z.tuple([z.number(), z.number()])).nullable(),
  address: z.string().nullable(),
  mine: z.boolean().describe('Added by the caller (only they can remove it)'),
  scan: z
    .object({
      url: z.string(),
      format: z.enum(SCAN_FORMATS),
      size: z.number(),
      uploadedAt: z.string(),
      transform: scanTransform,
      spots: z.array(z.object({ key: z.string(), x: z.number(), z: z.number(), yaw: z.number() })),
    })
    .nullable(),
});

export const placeResponse = z.object({
  name: z.string(),
  address: z.string().nullable(),
  kind: z.string().describe('What OpenStreetMap calls it: supermarket, mall, department_store...'),
  location: z.object({ lat: z.number(), lng: z.number() }),
  footprint: z.array(z.tuple([z.number(), z.number()])).nullable(),
  osm: z.object({ type: z.enum(['node', 'way', 'relation']), id: z.number() }),
  shop: z.boolean().describe('A shop or market (the others are listed after, in case the store is mapped as a plain building)'),
});

export const scanUploadResponse = z.object({
  mode: z.enum(['blob', 'local']).describe('blob: upload with Vercel Blob (token route); local: PUT the file to the local route (development only)'),
});

export type CatalogStore = z.infer<typeof storeResponse>;
export type Place = z.infer<typeof placeResponse>;
export type ScanTransform = z.infer<typeof scanTransform>;
