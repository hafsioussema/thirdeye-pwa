import { HttpError } from '../http/errors';
import type { FoundAddress } from './schemas';

// Address search and reverse lookup for logistics places, through OpenStreetMap's Nominatim. Usage policy
// (operations.osmfoundation.org/policies/nominatim): an identifying User-Agent, searches only when the person asks
// (a submit, never on each keystroke) and the © OpenStreetMap credit shown next to results. The route rate-limits too.

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const HEADERS = { 'User-Agent': 'ThirdEye-PWA/1.0 (school project; logistics address search)', 'Accept-Language': 'fr' };
/** Tunis: results near here come first, without excluding the rest. */
const DEFAULT_NEAR = { lat: 36.8065, lng: 10.1815 };

export type NominatimItem = {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  address?: Partial<Record<'house_number' | 'road' | 'pedestrian' | 'suburb' | 'neighbourhood' | 'city' | 'town' | 'village' | 'municipality' | 'county' | 'state', string>>;
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** One Nominatim result as the place form needs it: a one-line label, a street address, a city and the pin. */
export function toAddress(i: NominatimItem): FoundAddress {
  const a = i.address ?? {};
  const street = [a.house_number, a.road ?? a.pedestrian].filter(Boolean).join(' ');
  const place = i.name && i.name !== (a.road ?? a.pedestrian) ? i.name : '';
  return {
    label: i.display_name.slice(0, 200),
    address: [place, street, a.suburb ?? a.neighbourhood].filter(Boolean).join(', ').slice(0, 160),
    city: (a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? a.state ?? '').slice(0, 60),
    location: { lat: round(Number(i.lat)), lng: round(Number(i.lon)) },
  };
}

async function nominatim<T>(path: string, params: URLSearchParams): Promise<T> {
  try {
    const res = await fetch(`${NOMINATIM}/${path}?${params}`, { headers: HEADERS, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    return (await res.json()) as T;
  } catch {
    throw new HttpError(502, 'Address search is unavailable right now', 'GEOCODE_UNAVAILABLE');
  }
}

export async function searchAddress(q: { q: string; lat?: number; lng?: number }): Promise<FoundAddress[]> {
  const near = q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : DEFAULT_NEAR;
  const params = new URLSearchParams({
    q: q.q,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '6',
    viewbox: `${near.lng - 0.6},${near.lat + 0.6},${near.lng + 0.6},${near.lat - 0.6}`, // nearby first, not only nearby
  });
  const items = await nominatim<NominatimItem[]>('search', params);
  return items.map(toAddress);
}

/** The address under a pin, or null where there is none (the sea, the desert). */
export async function reverseGeocode(lat: number, lng: number): Promise<FoundAddress | null> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'jsonv2', addressdetails: '1', zoom: '18' });
  const item = await nominatim<NominatimItem | { error: string }>('reverse', params);
  if ('error' in item) return null;
  // Keep the exact pin the person chose, not the centre of the building Nominatim matched.
  return { ...toAddress(item), location: { lat: round(lat), lng: round(lng) } };
}
