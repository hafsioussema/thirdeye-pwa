import type { AssetCategory } from './schemas';

// Lot 3: how big a piece is for loading (packed for transport, in cm), and how it may travel. A piece can carry its
// own size (asset.load); otherwise its category's below. `upright`: never laid down; `top`: something may go on it.

export type LoadSpec = { l: number; w: number; h: number; upright: boolean; top: boolean };

export const CATEGORY_LOAD: Record<AssetCategory, LoadSpec> = {
  kiosk: { l: 60, w: 50, h: 170, upright: true, top: false },
  counter: { l: 120, w: 50, h: 100, upright: true, top: true },
  rollup: { l: 90, w: 15, h: 15, upright: false, top: true }, // in its bag
  totem: { l: 50, w: 40, h: 180, upright: true, top: false },
  tablet: { l: 30, w: 22, h: 8, upright: false, top: true }, // in its box
  screen: { l: 105, w: 15, h: 70, upright: true, top: false }, // 43" in its carton, on its edge
  fridge: { l: 60, w: 65, h: 180, upright: true, top: false },
  lighting: { l: 30, w: 20, h: 20, upright: false, top: true },
  furniture: { l: 45, w: 45, h: 80, upright: true, top: false },
  other: { l: 50, w: 40, h: 40, upright: false, top: true },
};

export const loadOf = (a: { category: AssetCategory; load?: LoadSpec | null }): LoadSpec => a.load ?? CATEGORY_LOAD[a.category];
