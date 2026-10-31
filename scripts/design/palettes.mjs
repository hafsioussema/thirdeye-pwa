// Source of truth for the design palettes under evaluation (docs/design/01-direction.md).
// Tokens marked "derived" are not in the brief: they were added because the brief's single `border` token
// is a decorative hairline (fails 3:1) and there was no focus-ring token.
const base = {
  A: {
    name: 'Pétrole et corail',
    light: { bg: '#F4F7F6', surface: '#FFFFFF', border: '#D7E2E0', ink: '#10211F', inkMuted: '#4A5E5B', primary: '#0F6B63', onPrimary: '#FFFFFF', accent: '#FF6B4A', onAccent: '#10211F' },
    dark: { bg: '#0C1211', surface: '#141D1C', border: '#25332F', ink: '#E6EEEC', inkMuted: '#9DB1AD', primary: '#3FC1B2', onPrimary: '#0C1211', accent: '#FF8266', onAccent: '#0C1211' },
  },
  B: {
    name: 'Marine et orange',
    light: { bg: '#F5F6F8', surface: '#FFFFFF', border: '#DCE1E8', ink: '#0E1B2E', inkMuted: '#4B5A70', primary: '#12356B', onPrimary: '#FFFFFF', accent: '#F26B21', onAccent: '#0E1B2E' },
    dark: { bg: '#0B0F16', surface: '#121923', border: '#243042', ink: '#E8EDF5', inkMuted: '#9AA8BD', primary: '#7AA7FF', onPrimary: '#0B0F16', accent: '#FF8A3D', onAccent: '#0B0F16' },
  },
  C: {
    name: 'Graphite et citron',
    light: { bg: '#F2F2EE', surface: '#FFFFFF', border: '#DDDDD6', ink: '#151515', inkMuted: '#555550', primary: '#151515', onPrimary: '#FFFFFF', accent: '#C8F031', onAccent: '#151515' },
    dark: { bg: '#0D0D0C', surface: '#161615', border: '#2A2A27', ink: '#F0F0EA', inkMuted: '#A3A39B', primary: '#F0F0EA', onPrimary: '#0D0D0C', accent: '#D2F545', onAccent: '#0D0D0C' },
  },
};

// Status pairs (background / text), identical for every direction.
export const status = {
  light: {
    success: { bg: '#E3F6EE', text: '#0B6B49' },
    warning: { bg: '#FFF3D6', text: '#8A5200' },
    danger: { bg: '#FDECEA', text: '#B3261E' },
    info: { bg: '#E6F1FE', text: '#0F5FB8' },
  },
  dark: {
    success: { bg: '#0F3A2B', text: '#4ADE9E' },
    warning: { bg: '#3A2A08', text: '#F5C451' },
    danger: { bg: '#3D1715', text: '#FF8A85' },
    info: { bg: '#12284A', text: '#7CB8FF' },
  },
};

// Stops of a delivery run (logistics load plan): a fill per stop and the text written on it, identical for every
// direction. Never the only signal: the stop number is always written on the piece.
export const stops = {
  light: [
    { fill: '#0F6B63', text: '#FFFFFF' },
    { fill: '#B4441F', text: '#FFFFFF' },
    { fill: '#4F46A5', text: '#FFFFFF' },
    { fill: '#8A5200', text: '#FFFFFF' },
    { fill: '#1F6FB2', text: '#FFFFFF' },
    { fill: '#9B2C6B', text: '#FFFFFF' },
  ],
  dark: [
    { fill: '#3FC1B2', text: '#0C1211' },
    { fill: '#FF8A5C', text: '#0C1211' },
    { fill: '#A9A3FF', text: '#0C1211' },
    { fill: '#F5C451', text: '#0C1211' },
    { fill: '#7CB8FF', text: '#0C1211' },
    { fill: '#F28DC4', text: '#0C1211' },
  ],
};

// Series of a chart, in this fixed order, checked with the dataviz validator (colour-blind separation, lightness, chroma)
// for each theme: a theme's own steps, not a flip. Identical for every direction.
export const charts = {
  light: ['#0A8A5C', '#5148B0', '#C04A22'],
  dark: ['#129688', '#857EE6', '#DF6A39'],
};

// --- derived tokens ---------------------------------------------------------------------------------------
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (from, to, t) => hex(rgb(from).map((v, i) => v + (rgb(to)[i] - v) * t));

/** Smallest step from `from` toward `to` that reaches `min` contrast against every color in `against`. */
function towards(from, to, against, min) {
  for (let t = 0; t <= 1.0001; t += 0.01) {
    const c = mix(from, to, t);
    if (against.every((bg) => ratio(c, bg) >= min)) return c;
  }
  throw new Error(`no ${from} -> ${to} mix reaches ${min}:1`);
}

function finalize(t, dark) {
  return {
    ...t,
    // Control borders (inputs, checkboxes, outlined buttons) must reach 3:1; `border` stays a decorative hairline.
    borderStrong: towards(t.border, t.ink, [t.bg, t.surface], 3.1),
    // Focus ring: the brand primary, drawn 2px with a 2px offset so it also works on filled buttons.
    ring: t.primary,
    // Subtle fill for hover rows, skeletons, inactive chips (shadcn's muted/secondary/accent).
    muted: mix(t.bg, t.border, 0.55),
    // Brand panels (hero, final CTA): light = primary, dark = deep primary-tinted surface instead of a bright slab.
    panel: dark ? mix(t.surface, t.primary, 0.24) : t.primary,
    onPanel: dark ? t.ink : t.onPrimary,
    // Accent-coloured text/icons on neutral grounds (the raw accent is a FILL color paired with onAccent).
    accentStrong: towards(t.accent, t.ink, [t.bg, t.surface], 4.5),
  };
}

export const palettes = Object.fromEntries(
  Object.entries(base).map(([id, p]) => [id, { ...p, light: finalize(p.light, false), dark: finalize(p.dark, true) }]),
);
