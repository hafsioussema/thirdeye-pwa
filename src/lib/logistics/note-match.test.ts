import { describe, expect, it } from 'vitest';
import { categoryOf, matchNote, noteNumber } from './note-match';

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

  it('adds up the lines of one category: our own note prints one line per piece', () => {
    const out = matchNote(
      [
        { designation: 'Roll-up « Rentrée »', quantity: 1, reference: '8FSGB8' }, { designation: 'Roll-up « Rentrée »', quantity: 1, reference: '4EN7LU' },
        { designation: 'Tablette Samsung Tab A9', quantity: 1, reference: 'RXZCN2' },
        { designation: 'Spot LED sur pince', quantity: 1, reference: '98BYFS' }, { designation: 'Spot LED sur pince', quantity: 1, reference: 'MYQGBL' },
      ],
      [{ category: 'rollup', quantity: 2 }, { category: 'tablet', quantity: 1 }, { category: 'lighting', quantity: 2 }],
    );
    expect(out.map((l) => [l.designation, l.quantity, l.expected, l.reference])).toEqual([
      ['Roll-up « Rentrée »', 2, 2, '8FSGB8, 4EN7LU'], ['Tablette Samsung Tab A9', 1, 1, 'RXZCN2'], ['Spot LED sur pince', 2, 2, '98BYFS, MYQGBL'],
    ]);
  });

  it("reads the order's number through look-alike characters, and keeps another number as read", () => {
    expect(noteNumber('R55967', 'R559G7')).toBe('R559G7');
    expect(noteNumber('r559g7 ', 'R559G7')).toBe('R559G7');
    expect(noteNumber('K7QX3M', 'R559G7')).toBe('K7QX3M');
    expect(noteNumber('', 'R559G7')).toBe('');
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
