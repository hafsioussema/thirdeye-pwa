"""Tiling shared with the studio (src/lib/layouts/plan-tiles.ts tileOrigins) and the scorer."""
from __future__ import annotations

from collections.abc import Iterator

from PIL import Image

from .draw import PxBox

TILE, OVERLAP, PAD = 640, 128, (114, 114, 114)


def tile_origins(size: int, tile: int = TILE, overlap: int = OVERLAP) -> list[int]:
    if size <= tile:
        return [0]
    stride = tile - overlap
    return sorted(set(list(range(0, size - tile, stride)) + [size - tile]))


def cut_tiles(image: Image.Image, boxes: list[PxBox], min_visible: float = 0.4) -> Iterator[tuple[int, int, Image.Image, list[PxBox]]]:
    w, h = image.size
    for ty in tile_origins(h):
        for tx in tile_origins(w):
            tile = Image.new("RGB", (TILE, TILE), PAD)
            tile.paste(image.crop((tx, ty, min(tx + TILE, w), min(ty + TILE, h))), (0, 0))
            kept: list[PxBox] = []
            for c, x0, y0, x1, y1 in boxes:
                cx0, cy0 = max(x0, tx), max(y0, ty)
                cx1, cy1 = min(x1, tx + TILE, w), min(y1, ty + TILE, h)
                if cx1 - cx0 < 2 or cy1 - cy0 < 2:
                    continue
                if (cx1 - cx0) * (cy1 - cy0) < min_visible * (x1 - x0) * (y1 - y0):
                    continue
                kept.append((c, cx0 - tx, cy0 - ty, cx1 - tx, cy1 - ty))
            yield tx, ty, tile, kept
