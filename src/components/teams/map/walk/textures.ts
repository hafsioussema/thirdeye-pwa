// Textures of the walk-through, drawn at run time on canvases: nothing to download, no brand logos.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

/** One product texture: 4 bands (boxes, bottles, cans and jars, small packs), each 256 px high for about 4 m of shelf. */
export const PRODUCT_BANDS = 4;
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
  for (let band = 0; band < PRODUCT_BANDS; band++) {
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
