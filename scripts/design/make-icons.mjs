// Generates the PWA icons from the eye mark (almond + iris in the accent color + pupil).
// Usage: npm run icons   (reads colors from src/lib/brand.ts, writes public/icons/*)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const src = readFileSync('src/lib/brand.ts', 'utf8');
const color = (key) => src.match(new RegExp(`${key}:\\s*"(#[0-9A-Fa-f]{6})"`))?.[1] ?? (() => { throw new Error(`brand.${key} not found`); })();
const c = { bg: color('iconBackground'), almond: color('iconAlmond'), iris: color('iconIris'), pupil: color('iconPupil') };

// `scale` < 1 keeps the mark inside the maskable safe zone (the OS may crop up to ~20% around the edge).
const svg = (scale, rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" ${rounded ? 'rx="112" ' : ''}fill="${c.bg}"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M64 256 Q256 96 448 256 Q256 416 64 256 Z" fill="${c.almond}"/>
    <circle cx="256" cy="256" r="74" fill="${c.iris}"/>
    <circle cx="256" cy="256" r="30" fill="${c.pupil}"/>
  </g>
</svg>`;

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon.svg', svg(1, true));
const png = (name, size, scale, rounded) => sharp(Buffer.from(svg(scale, rounded))).resize(size, size).png().toFile(`public/icons/${name}`);
await Promise.all([
  png('icon-192.png', 192, 1, true),
  png('icon-512.png', 512, 1, true),
  png('icon-maskable-512.png', 512, 0.72, false), // full-bleed background, mark in the safe zone
  png('apple-touch-icon.png', 180, 0.86, false), // iOS applies its own rounded mask
]);
console.log('icons written to public/icons');
