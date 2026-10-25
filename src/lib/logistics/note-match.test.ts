import { describe, expect, it } from 'vitest';
import { categoryOf, matchNote } from './note-match';

describe('delivery note lines to categories', () => {
  it('recognises French and English names, with or without accents or plurals', () => {
    expect(categoryOf('Roll-up 85x200 Été')).toBe('rollup');
    expect(categoryOf('ROLLUPS promo')).toBe('rollup');
    expect(categoryOf('Comptoir blanc lumineux')).toBe('counter');
    expect(categoryOf('Écran 43 pouces')).toBe('screen');
    expect(categoryOf('Réfrigérateur vitrine')).toBe('fridge');
    expect(categoryOf('Tabourets hauts')).toBe('furniture');
    expect(categoryOf('Carton de goodies')).toBeNull();
  });

  it('does not match a word inside another word', () => {
    expect(categoryOf('Barquettes')).toBeNull(); // not "bar"
  });

  it('puts the expected quantity next to each line read', () => {
    const out = matchNote(
      [{ designation: 'Roll-up', quantity: 3, reference: '' }, { designation: 'Flyers', quantity: 500, reference: 'FL-1' }],
      [{ category: 'rollup', quantity: 4 }],
    );
    expect(out).toEqual([
      { designation: 'Roll-up', quantity: 3, reference: '', category: 'rollup', expected: 4 },
      { designation: 'Flyers', quantity: 500, reference: 'FL-1', category: null, expected: 0 },
    ]);
  });
});
