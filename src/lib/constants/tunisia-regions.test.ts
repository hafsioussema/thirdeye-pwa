import { describe, expect, it } from 'vitest';
import { findRegionByCity } from './tunisia-regions';

describe('findRegionByCity', () => {
  it('detects a Tunisian delegation and returns its governorate and name', () => {
    const result = findRegionByCity('La Marsa');
    expect(result).not.toBeNull();
    expect(result?.governorate).toBe('Tunis');
    expect(result?.city).toBe('La Marsa');
  });

  it('detects a Tunisian governorate directly', () => {
    const result = findRegionByCity('Sousse');
    expect(result).not.toBeNull();
    expect(result?.governorate).toBe('Sousse');
  });

  it('rejects foreign cities like Dakar / Sénégal without fallback', () => {
    expect(findRegionByCity('Dakar')).toBeNull();
    expect(findRegionByCity('Sénégal')).toBeNull();
    expect(findRegionByCity('Dakar, Sénégal')).toBeNull();
    expect(findRegionByCity('Paris, France')).toBeNull();
    expect(findRegionByCity('Abidjan')).toBeNull();
    expect(findRegionByCity('Casablanca')).toBeNull();
  });

  it('returns null for empty, whitespace or non-existent locations', () => {
    expect(findRegionByCity('')).toBeNull();
    expect(findRegionByCity('   ')).toBeNull();
    expect(findRegionByCity(null)).toBeNull();
    expect(findRegionByCity(undefined)).toBeNull();
    expect(findRegionByCity('NullePartInconnue123')).toBeNull();
  });
});
