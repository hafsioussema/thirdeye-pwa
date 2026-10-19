// Textures of the walk-through, drawn at run time on canvases: nothing to download, no brand logos.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

/** One product texture: bands of 256 px, each about 4 m of shelf: boxes, bottles, cans and jars, small packs, bread, and
 *  (seen from above) crates of fruit and vegetables. */
export const BAND = { boxes: 0, bottles: 1, jars: 2, packs: 3, bread: 4, fruit: 5 } as const;
export const PRODUCT_BANDS = 6;
/** Metres of shelf one product texture covers across. */
export const PRODUCT_METRES = 4;

/** Seeded random numbers, so a store looks the same on every visit. */
export function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const finish = (canvas: HTMLCanvasElement, repeat = true): Texture => {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
};

/** Packaging colours: many hues, a few muted, like a real aisle. */
const pack = (rnd: () => number) => `hsl(${Math.floor(rnd() * 360)} ${45 + rnd() * 45}% ${32 + rnd() * 34}%)`;

export function productTexture(seed = 7): Texture {
  const W = 1024;
  const H = 256 * PRODUCT_BANDS;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const rnd = random(seed);
  g.fillStyle = "hsl(200 6% 22%)"; // shelf back, in the shadow of the boards
  g.fillRect(0, 0, W, H);
  bread(g, 4 * 256, rnd);
  fruit(g, 5 * 256, rnd);
  for (let band = 0; band < 4; band++) {
    const floor = (band + 1) * 256 - 8;
    let x = 2;
    while (x < W - 10) {
      // A facing: 2 to 5 identical packs side by side.
      const kind = band;
      const w = kind === 1 ? 26 + rnd() * 14 : kind === 2 ? 30 + rnd() * 20 : kind === 3 ? 22 + rnd() * 16 : 40 + rnd() * 34;
      const h = (kind === 0 ? 0.78 + rnd() * 0.17 : kind === 1 ? 0.72 + rnd() * 0.22 : kind === 2 ? 0.45 + rnd() * 0.3 : 0.4 + rnd() * 0.35) * 236;
      const colour = pack(rnd);
      const label = rnd() < 0.5 ? "hsl(40 30% 96%)" : pack(rnd);
      const n = 2 + Math.floor(rnd() * 4);
      for (let i = 0; i < n && x + w < W - 2; i++) {
        const top = floor - h;
        g.fillStyle = colour;
        if (kind === 1) {
          // Bottle: body, shoulder, neck and cap.
          g.beginPath();
          g.roundRect(x + 2, top + h * 0.28, w - 4, h * 0.72, 5);
          g.fill();
          g.fillRect(x + w * 0.36, top + h * 0.06, w * 0.28, h * 0.25);
          g.fillStyle = "hsl(0 0% 92%)";
          g.fillRect(x + w * 0.33, top, w * 0.34, h * 0.07);
          g.fillStyle = label;
          g.fillRect(x + 2, top + h * 0.5, w - 4, h * 0.22);
        } else if (kind === 2) {
          // Can or jar: rounded, with a lid line.
          g.beginPath();
          g.roundRect(x + 2, top, w - 4, h, 6);
          g.fill();
          g.fillStyle = "hsl(0 0% 80%)";
          g.fillRect(x + 2, top, w - 4, 6);
          g.fillStyle = label;
          g.fillRect(x + 2, top + h * 0.35, w - 4, h * 0.35);
        } else {
          // Box: a light edge, a label and a few "lines of text".
          g.fillRect(x + 1, top, w - 2, h);
          g.fillStyle = "rgb(255 255 255 / 0.18)";
          g.fillRect(x + 1, top, 4, h);
          g.fillStyle = label;
          g.fillRect(x + 6, top + h * 0.18, w - 12, h * 0.28);
          g.fillStyle = "rgb(0 0 0 / 0.35)";
          for (let l = 0; l < 3; l++) g.fillRect(x + 8, top + h * (0.55 + l * 0.1), (w - 16) * (0.5 + rnd() * 0.5), 3);
        }
        x += w;
      }
      x += 3 + rnd() * 6; // the next product
    }
    // Shadow line under the products, on the board.
    g.fillStyle = "hsl(200 8% 12%)";
    g.fillRect(0, floor, W, 8);
  }
  return finish(c);
}

/** Bread on wooden shelves: round loaves, baguettes in baskets, small rolls. Band starting at canvas row `y`. */
function bread(g: CanvasRenderingContext2D, y: number, rnd: () => number) {
  g.fillStyle = "hsl(28, 35%, 30%)"; // wooden back
  g.fillRect(0, y, 1024, 256);
  const floor = y + 248;
  const crust = () => `hsl(${26 + rnd() * 12} ${55 + rnd() * 20}% ${38 + rnd() * 16}%)`;
  let x = 4;
  while (x < 1000) {
    const kind = rnd();
    if (kind < 0.4) {
      // Round loaves, two high.
      const r = 26 + rnd() * 10;
      for (let k = 0; k < 3 && x + 2 * r < 1020; k++) {
        for (const lift of [0, 1]) {
          const cy = floor - r * 0.75 - lift * r * 1.2;
          const grad = g.createRadialGradient(x + r * 0.8, cy - r * 0.4, 2, x + r, cy, r * 1.1);
          grad.addColorStop(0, "hsl(38 70% 70%)");
          grad.addColorStop(1, crust());
          g.fillStyle = grad;
          g.beginPath();
          g.ellipse(x + r, cy, r, r * 0.75, 0, 0, Math.PI * 2);
          g.fill();
        }
        x += 2 * r + 2;
      }
    } else if (kind < 0.75) {
      // Baguettes standing in a basket.
      const w = 70 + rnd() * 40;
      for (let k = 0; k < 7; k++) {
        g.fillStyle = crust();
        g.beginPath();
        g.roundRect(x + 4 + k * (w / 7), floor - 200 - rnd() * 30, w / 7 - 2, 200, 6);
        g.fill();
      }
      g.fillStyle = "hsl(35 45% 45%)";
      g.fillRect(x, floor - 70, w + 6, 70);
      g.fillStyle = "rgb(0 0 0 / 0.18)";
      for (let k = 0; k < 4; k++) g.fillRect(x, floor - 64 + k * 16, w + 6, 3);
      x += w + 14;
    } else {
      // Small rolls in a heap.
      for (let k = 0; k < 9; k++) {
        g.fillStyle = crust();
        g.beginPath();
        g.ellipse(x + 14 + (k % 3) * 26 + (k > 5 ? 13 : 0), floor - 14 - Math.floor(k / 3) * 22, 14, 11, 0, 0, Math.PI * 2);
        g.fill();
      }
      x += 96;
    }
  }
  g.fillStyle = "hsl(25 30% 18%)";
  g.fillRect(0, floor, 1024, 8);
}

/** Crates of fruit and vegetables seen from above: 8 columns of 128 px, one kind each, on a wooden crate colour. */
function fruit(g: CanvasRenderingContext2D, y: number, rnd: () => number) {
  const kinds = [
    [0, 75, 45], [28, 90, 52], [52, 92, 55], [100, 55, 38], [8, 80, 40], [120, 40, 30], [45, 70, 60], [330, 55, 40],
  ]; // apples, oranges, lemons, limes and greens, tomatoes, courgettes, potatoes, onions
  g.fillStyle = "hsl(32 40% 50%)"; // crate wood
  g.fillRect(0, y, 1024, 256);
  kinds.forEach(([h, sat, l], col) => {
    const x0 = col * 128;
    g.fillStyle = "hsl(32 35% 38%)";
    g.fillRect(x0 + 20, y + 6, 85, 244);
    for (let k = 0; k < 120; k++) {
      const r = col === 5 ? 9 : 10 + rnd() * 3;
      const cx = x0 + 24 + rnd() * 77;
      const cy = y + 10 + rnd() * 236;
      const grad = g.createRadialGradient(cx - r * 0.35, cy - r * 0.35, 1, cx, cy, r);
      grad.addColorStop(0, `hsl(${h} ${sat}% ${Math.min(85, l + 25)}%)`);
      grad.addColorStop(1, `hsl(${h + (rnd() - 0.5) * 10} ${sat}% ${l - 8}%)`);
      g.fillStyle = grad;
      g.beginPath();
      if (col === 5) g.ellipse(cx, cy, r * 2, r * 0.8, rnd() * Math.PI, 0, Math.PI * 2);
      else g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
    }
  });
  g.fillStyle = "hsl(32 40% 46%)"; // the crate's sides (other faces use this row)
  g.fillRect(0, y + 248, 1024, 8);
}

/** Large light floor tiles with thin grout lines, 4 × 4 tiles per texture. */
export function floorTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const rnd = random(3);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = `hsl(40 12% ${86 + rnd() * 5}%)`;
      g.fillRect(i * 128, j * 128, 128, 128);
      // A little speckle, as on terrazzo.
      for (let s = 0; s < 60; s++) {
        g.fillStyle = `hsl(30 10% ${60 + rnd() * 25}% / 0.35)`;
        g.fillRect(i * 128 + rnd() * 128, j * 128 + rnd() * 128, 2, 2);
      }
    }
  }
  g.strokeStyle = "hsl(40 8% 66%)";
  g.lineWidth = 2;
  for (let k = 0; k <= 4; k++) {
    g.beginPath();
    g.moveTo(k * 128, 0);
    g.lineTo(k * 128, 512);
    g.moveTo(0, k * 128);
    g.lineTo(512, k * 128);
    g.stroke();
  }
  return finish(c);
}

/** Wall: a band in the brand colour at the bottom, a thin accent line, then light paint. One texture per 4 m across. */
export function wallTexture(brand: string, accent: string, height: number): Texture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 512;
  const g = c.getContext("2d")!;
  const band = Math.round((1.1 / height) * 512);
  g.fillStyle = "hsl(40 20% 95%)";
  g.fillRect(0, 0, 64, 512);
  g.fillStyle = brand;
  g.fillRect(0, 512 - band, 64, band);
  g.fillStyle = accent;
  g.fillRect(0, 512 - band - 10, 64, 10);
  return finish(c);
}

/** A soft dark patch, for the contact shadows under shelves and counters. */
export function shadowTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, "rgb(0 0 0 / 0.55)");
  grad.addColorStop(1, "rgb(0 0 0 / 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return finish(c, false);
}

/** A sign or banner: text centred on a coloured board, in the app's font. */
export function signTexture(text: string, opts: { background: string; color: string; font: string; width?: number; height?: number; stripe?: string; small?: string }): Texture {
  const W = opts.width ?? 1024;
  const H = opts.height ?? 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = opts.background;
  g.fillRect(0, 0, W, H);
  if (opts.stripe) {
    g.fillStyle = opts.stripe;
    g.fillRect(0, H - H * 0.08, W, H * 0.08);
  }
  g.fillStyle = opts.color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  // As big as fits, on up to two lines.
  const words = text.split(/\s+/);
  let size = Math.round(Math.min(H * 0.42, W * 0.16));
  let lines = [text];
  for (; size > 16; size -= 4) {
    g.font = `700 ${size}px ${opts.font}`;
    if (g.measureText(text).width <= W * 0.86) {
      lines = [text];
      break;
    }
    const half = Math.ceil(words.length / 2);
    const two = [words.slice(0, half).join(" "), words.slice(half).join(" ")];
    if (words.length > 1 && two.every((l) => g.measureText(l).width <= W * 0.86) && size * 2.3 < H) {
      lines = two;
      break;
    }
  }
  const y0 = H / 2 - ((lines.length - 1) * size * 1.1) / 2 - (opts.small ? H * 0.08 : 0);
  lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * size * 1.1));
  if (opts.small) {
    g.font = `600 ${Math.round(size * 0.45)}px ${opts.font}`;
    g.globalAlpha = 0.85;
    g.fillText(opts.small, W / 2, H * 0.82);
    g.globalAlpha = 1;
  }
  return finish(c, false);
}

/** The largest font size (and lines, at most `max`) at which `text` fits in `w` × `h`. */
function fit(g: CanvasRenderingContext2D, text: string, w: number, h: number, max: number, weight: number, font: string, start: number) {
  const words = text.split(/\s+/).filter(Boolean);
  for (let size = Math.round(start); size > 12; size -= 2) {
    g.font = `${weight} ${size}px ${font}`;
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width <= w || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    if (lines.length <= max && lines.every((l) => g.measureText(l).width <= w) && lines.length * size * 1.12 <= h) return { size, lines };
  }
  g.font = `${weight} 12px ${font}`;
  return { size: 12, lines: [text] };
}

/**
 * A brand panel for a stand made from a template: the brand's colour, its logo on a white plate, the stand's name and
 * its tagline. Tall panels put the logo above the text, wide ones beside it. `name` alone when there is nothing else.
 */
export function brandTexture(o: {
  name: string;
  tagline?: string | null;
  logo?: ImageBitmap | null;
  background: string;
  color: string;
  stripe: string;
  font: string;
  width: number;
  height: number;
}): Texture {
  const { width: W, height: H } = o;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = o.background;
  g.fillRect(0, 0, W, H);
  g.fillStyle = o.stripe;
  g.fillRect(0, H * 0.93, W, H * 0.07);
  const tall = H > W * 1.2;
  const pad = Math.min(W, H) * 0.08;
  // The text box, and the logo's square plate (if any).
  let box = { x: pad, y: pad, w: W - 2 * pad, h: H * 0.93 - 2 * pad };
  if (o.logo) {
    const side = tall ? Math.min(W - 2 * pad, H * 0.36) : Math.min(H * 0.93 - 2 * pad, W * 0.34);
    const px = tall ? (W - side) / 2 : pad;
    const py = tall ? pad : (H * 0.93 - side) / 2;
    g.fillStyle = "hsl(0, 0%, 100%)";
    g.beginPath();
    g.roundRect(px, py, side, side, side * 0.12);
    g.fill();
    const inner = side * 0.82;
    const k = Math.min(inner / o.logo.width, inner / o.logo.height);
    const [lw, lh] = [o.logo.width * k, o.logo.height * k];
    g.drawImage(o.logo, px + (side - lw) / 2, py + (side - lh) / 2, lw, lh);
    box = tall ? { x: pad, y: py + side + pad * 0.8, w: W - 2 * pad, h: H * 0.93 - side - pad * 2.8 } : { x: px + side + pad, y: pad, w: W - side - pad * 3, h: H * 0.93 - 2 * pad };
  }
  g.fillStyle = o.color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const taglineH = o.tagline ? box.h * 0.3 : 0;
  const name = fit(g, o.name, box.w, box.h - taglineH, tall ? 3 : 2, 800, o.font, Math.min(box.h * 0.5, box.w * 0.28));
  const tag = o.tagline ? fit(g, o.tagline, box.w, taglineH, 2, 600, o.font, Math.min(name.size * 0.5, taglineH * 0.6)) : null;
  const total = name.lines.length * name.size * 1.12 + (tag ? tag.lines.length * tag.size * 1.2 + name.size * 0.3 : 0);
  let y = box.y + (box.h - total) / 2 + name.size * 0.56;
  const x = box.x + box.w / 2;
  g.font = `800 ${name.size}px ${o.font}`;
  for (const l of name.lines) {
    g.fillText(l, x, y);
    y += name.size * 1.12;
  }
  if (tag) {
    y += name.size * 0.3 - name.size * 0.56 + tag.size * 0.6;
    g.font = `600 ${tag.size}px ${o.font}`;
    g.globalAlpha = 0.88;
    for (const l of tag.lines) {
      g.fillText(l, x, y);
      y += tag.size * 1.2;
    }
    g.globalAlpha = 1;
  }
  return finish(c, false);
}
