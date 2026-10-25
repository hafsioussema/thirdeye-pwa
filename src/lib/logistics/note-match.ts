import type { AssetCategory } from './schemas';

// Lines read on a paper delivery note (AI) -> our categories, so the person can compare them with the order at a glance.
// Pure: no I/O. The AI proposes, the person decides.

const WORDS: Record<Exclude<AssetCategory, 'other'>, string[]> = {
  kiosk: ['borne', 'kiosque', 'kiosk'],
  counter: ['comptoir', 'counter', 'desk', 'bar'],
  rollup: ['roll-up', 'rollup', 'roll up', 'kakemono', 'banner', 'banniere'],
  totem: ['totem', 'colonne'],
  tablet: ['tablette', 'tablet', 'ipad'],
  screen: ['ecran', 'screen', 'tv', 'moniteur', 'display'],
  fridge: ['frigo', 'refrigerateur', 'fridge', 'vitrine refrigeree', 'congelateur'],
  lighting: ['eclairage', 'spot', 'lampe', 'lumiere', 'led', 'projecteur'],
  furniture: ['chaise', 'table', 'tabouret', 'mobilier', 'etagere', 'presentoir', 'meuble'],
};

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Our category for a line of the note, or null when nothing fits. */
export function categoryOf(designation: string): AssetCategory | null {
  const text = plain(designation);
  for (const [category, words] of Object.entries(WORDS) as [AssetCategory, string[]][]) {
    if (words.some((w) => new RegExp(`(^|[^a-z])${w.replace(/[-\s]/g, '[-\\s]?')}s?([^a-z]|$)`).test(text))) return category;
  }
  return null;
}

/** Each line read, with its category and how many of that category the order expects. */
export function matchNote(lines: { designation: string; quantity: number; reference: string }[], expected: { category: AssetCategory; quantity: number }[]) {
  const wanted = new Map(expected.map((e) => [e.category, e.quantity]));
  return lines.map((l) => {
    const category = categoryOf(l.designation);
    return { ...l, category, expected: category ? (wanted.get(category) ?? 0) : 0 };
  });
}
