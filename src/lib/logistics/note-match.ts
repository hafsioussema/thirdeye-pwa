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

type Line = { designation: string; quantity: number; reference: string };

/**
 * The lines read, one per category of the order, with how many it expects. Lines of the same category are added up
 * first: our own delivery note prints one line per piece (2 roll-ups are 2 lines of 1), and another supplier's may
 * split a category too. A line that fits no category stays on its own (by its designation).
 */
export function matchNote(lines: Line[], expected: { category: AssetCategory; quantity: number }[]) {
  const wanted = new Map(expected.map((e) => [e.category, e.quantity]));
  const groups = new Map<string, Line & { category: AssetCategory | null; names: string[]; refs: string[] }>();
  for (const l of lines) {
    const category = categoryOf(l.designation);
    const key = category ?? `?${plain(l.designation).trim()}`;
    const g = groups.get(key) ?? { designation: '', quantity: 0, reference: '', category, names: [], refs: [] };
    g.quantity += l.quantity;
    if (!g.names.includes(l.designation.trim())) g.names.push(l.designation.trim());
    if (l.reference.trim()) g.refs.push(l.reference.trim());
    groups.set(key, g);
  }
  return [...groups.values()].map(({ names, refs, category, quantity }) => ({
    designation: names.join(' + '), quantity, reference: refs.join(', '), category, expected: category ? (wanted.get(category) ?? 0) : 0,
  }));
}

// Letters and digits a camera or an AI mixes up in a printed code (ours avoid 0/O and 1/I, not these).
const LOOKALIKE: Record<string, string> = { G: '6', S: '5', B: '8', Z: '2', O: '0', Q: '0', D: '0', I: '1', L: '1', T: '7' };
const shape = (s: string) => [...s.toUpperCase().replace(/[^A-Z0-9]/g, '')].map((c) => LOOKALIKE[c] ?? c).join('');

/** The number read on the note, as the order's own when it is the same once look-alike characters are set aside. */
export const noteNumber = (read: string, order: string) => (read && shape(read) === shape(order) ? order : read.trim());
