"""Random but plausible supermarket geometry. Labels come from this geometry, never from the drawing."""
from __future__ import annotations

import random
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Box:
    cls: str
    x0: float
    y0: float
    x1: float
    y1: float


@dataclass
class Store:
    width: float  # metres of the whole sheet (sales floor + margins)
    depth: float
    boxes: list[Box] = field(default_factory=list)
    door_arcs: list[tuple[float, float, float]] = field(default_factory=list)  # hinge x, hinge y, radius


def _overlaps(a: Box, b: Box, gap: float) -> bool:
    return a.x0 < b.x1 + gap and b.x0 < a.x1 + gap and a.y0 < b.y1 + gap and b.y0 < a.y1 + gap


def sample_store(rng: random.Random) -> Store:
    width = rng.uniform(25, 120)
    depth = rng.uniform(20, min(80.0, width))
    t = rng.uniform(0.15, 0.4)  # wall thickness
    margin, title = 2.0, 4.0  # title block lives in the bottom margin
    store = Store(width=width + 2 * margin, depth=depth + 2 * margin + title)
    x0, y0, x1, y1 = margin, margin, margin + width, margin + depth

    # Outer walls; the bottom wall gets 1 to 3 entrance gaps.
    store.boxes += [Box("wall", x0, y0, x1, y0 + t), Box("wall", x0, y0, x0 + t, y1), Box("wall", x1 - t, y0, x1, y1)]
    cursor = x0
    for _ in range(rng.randint(1, 3)):
        gap_x = rng.uniform(cursor + 2, max(cursor + 2.5, x1 - 8))
        gap_w = rng.uniform(1.8, 5.0)
        if gap_x + gap_w > x1 - 2:
            break
        store.boxes.append(Box("wall", cursor, y1 - t, gap_x, y1))
        store.boxes.append(Box("entrance", gap_x, y1 - t - 0.4, gap_x + gap_w, y1 + 0.4))
        if rng.random() < 0.6:
            store.door_arcs.append((gap_x, y1 - t, gap_w))
        cursor = gap_x + gap_w
    store.boxes.append(Box("wall", cursor, y1 - t, x1, y1))

    ix0, iy0, ix1, iy1 = x0 + t + 1, y0 + t + 1, x1 - t - 1, y1 - t - 1
    fixtures: list[Box] = []

    def place(b: Box, gap: float = 0.8) -> bool:
        if b.x0 < ix0 or b.y0 < iy0 or b.x1 > ix1 or b.y1 > iy1:
            return False
        if any(_overlaps(b, f, gap) for f in fixtures):
            return False
        fixtures.append(b)
        store.boxes.append(b)
        return True

    # Cold cabinets along the top wall, then a few freezer islands.
    cd = rng.uniform(0.8, 1.2)
    start = ix0 + rng.uniform(0, 3)
    place(Box("cold", start, iy0, min(start + rng.uniform(0.3, 0.8) * (ix1 - ix0), ix1), iy0 + cd), gap=0.3)
    for _ in range(rng.randint(0, 4)):
        w, h = rng.uniform(2, 6), rng.uniform(1, 2)
        x, y = rng.uniform(ix0, max(ix0, ix1 - w)), rng.uniform(iy0, max(iy0, iy1 - h))
        place(Box("cold", x, y, x + w, y + h))

    # A checkout bank near the exit wall.
    lanes = rng.randint(4, 20)
    lane_w, lane_h = rng.uniform(1.0, 1.5), rng.uniform(2.0, 3.0)
    pitch = lane_w + rng.uniform(1.2, 2.0)
    bx = rng.uniform(ix0, max(ix0, ix1 - lanes * pitch))
    by = iy1 - lane_h - rng.uniform(0.5, 3.0)
    for k in range(lanes):
        place(Box("checkout", bx + k * pitch, by, bx + k * pitch + lane_w, by + lane_h), gap=0.2)

    # Gondola blocks between the cold wall and the checkouts.
    gd, aisle = rng.uniform(0.9, 2.4), rng.uniform(1.8, 3.5)
    span_x, top, bottom = ix1 - ix0 - 4, iy0 + cd + 3, by - 3
    length = min(rng.uniform(6, 30), max(span_x, 1.0))
    if rng.random() < 0.6:  # horizontal rows
        xs = ix0 + 2
        while xs + length <= ix1 - 2:
            y = top
            while y + gd <= bottom:
                place(Box("shelf", xs, y, xs + length, y + gd), gap=0.5)
                y += gd + aisle
            xs += length + rng.uniform(2.5, 5.0)
    else:  # vertical rows
        run = min(length, max(bottom - top, 1.0))
        x = ix0 + 2
        while x + gd <= ix1 - 2:
            place(Box("shelf", x, top, x + gd, top + run), gap=0.5)
            x += gd + aisle

    # A regular column grid where it is free.
    pitch_c, size_c = rng.uniform(6, 12), rng.uniform(0.4, 0.9)
    gy = iy0 + pitch_c / 2
    while gy + size_c <= iy1:
        gx = ix0 + pitch_c / 2
        while gx + size_c <= ix1:
            place(Box("column", gx, gy, gx + size_c, gy + size_c), gap=0.3)
            gx += pitch_c
        gy += pitch_c
    return store
