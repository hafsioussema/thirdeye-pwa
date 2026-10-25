import { describe, expect, it } from 'vitest';
import { toAddress } from './geocode';

describe('address search results', () => {
  it('turns a Nominatim result into a place address', () => {
    expect(
      toAddress({
        lat: '36.8782345',
        lon: '10.3247891',
        display_name: 'Carrefour La Marsa, Avenue de la République, La Marsa, Tunis, 2070, Tunisie',
        name: 'Carrefour La Marsa',
        address: { road: 'Avenue de la République', house_number: '12', suburb: 'Marsa Ville', city: 'La Marsa', state: 'Tunis' },
      }),
    ).toEqual({
      label: 'Carrefour La Marsa, Avenue de la République, La Marsa, Tunis, 2070, Tunisie',
      address: 'Carrefour La Marsa, 12 Avenue de la République, Marsa Ville',
      city: 'La Marsa',
      location: { lat: 36.878235, lng: 10.324789 },
    });
  });

  it('falls back to town, village or region for the city, and skips a name that is just the street', () => {
    const r = toAddress({ lat: '35.5', lon: '11.04', display_name: 'Route de Sousse, Monastir', name: 'Route de Sousse', address: { road: 'Route de Sousse', town: 'Monastir' } });
    expect(r.address).toBe('Route de Sousse');
    expect(r.city).toBe('Monastir');
    expect(toAddress({ lat: '0', lon: '0', display_name: 'Somewhere', address: { state: 'Kébili' } }).city).toBe('Kébili');
  });
});
