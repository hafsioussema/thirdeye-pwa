// WCAG 2.2 contrast check for the design palettes. Usage: node scripts/design/check-contrast.mjs [A|B|C] [--json]
// AA text >= 4.5:1, non-text UI (control borders, focus rings, icons) >= 3:1.
import { charts, palettes, status, stops } from './palettes.mjs';

const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
export const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Every pair we ship: [label, foreground, background, minimum ratio]. */
export function pairs(t, st, sp = [], ch = []) {
  const p = [
    ['ink on bg', t.ink, t.bg, 4.5],
    ['ink on surface', t.ink, t.surface, 4.5],
    ['ink-muted on bg', t.inkMuted, t.bg, 4.5],
    ['ink-muted on surface', t.inkMuted, t.surface, 4.5],
    ['on-panel on panel', t.onPanel, t.panel, 4.5],
    ['ink on muted', t.ink, t.muted, 4.5],
    ['ink-muted on muted', t.inkMuted, t.muted, 4.5],
    ['on-primary on primary', t.onPrimary, t.primary, 4.5],
    ['on-accent on accent', t.onAccent, t.accent, 4.5],
    ['primary (links) on bg', t.primary, t.bg, 4.5],
    ['primary (links) on surface', t.primary, t.surface, 4.5],
    ['border-strong (controls) vs bg', t.borderStrong, t.bg, 3],
    ['border-strong (controls) vs surface', t.borderStrong, t.surface, 3],
    ['ring (focus) vs bg', t.ring, t.bg, 3],
    ['ring (focus) vs surface', t.ring, t.surface, 3],
    ['accent-strong (text/icons) on bg', t.accentStrong, t.bg, 4.5],
    ['accent-strong (text/icons) on surface', t.accentStrong, t.surface, 4.5],
    ['primary (graphics) vs surface', t.primary, t.surface, 3],
  ];
  for (const [k, v] of Object.entries(st)) p.push([`status ${k}: text on bg`, v.text, v.bg, 4.5]);
  sp.forEach((s, i) => p.push([`stop ${i + 1}: number on its fill`, s.text, s.fill, 4.5], [`stop ${i + 1}: fill vs surface`, s.fill, t.surface, 3]));
  ch.forEach((c, i) => p.push([`chart ${i + 1}: fill vs surface`, c, t.surface, 3]));
  return p;
}

export function run(set = palettes, { quiet = false } = {}) {
  const results = [];
  for (const [id, pal] of Object.entries(set)) {
    for (const theme of ['light', 'dark']) {
      for (const [label, fg, bg, min] of pairs(pal[theme], status[theme], stops[theme], charts[theme])) {
        const r = ratio(fg, bg);
        results.push({ direction: id, theme, label, fg, bg, ratio: Math.round(r * 100) / 100, min, pass: r >= min });
      }
    }
  }
  if (!quiet) {
    for (const r of results.filter((x) => !x.pass)) console.log(`FAIL ${r.direction} ${r.theme.padEnd(5)} ${r.label.padEnd(36)} ${r.fg} on ${r.bg} = ${r.ratio} (< ${r.min})`);
    const failed = results.filter((x) => !x.pass).length;
    console.log(`${results.length - failed}/${results.length} pairs pass`);
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.find((a) => ['A', 'B', 'C'].includes(a));
  const set = only ? { [only]: palettes[only] } : palettes;
  const results = run(set, { quiet: process.argv.includes('--json') });
  if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2));
  process.exit(results.every((r) => r.pass) ? 0 : 1);
}
