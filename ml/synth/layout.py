"""Random but plausible supermarket geometry. Labels come from this geometry, never from the drawing."""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

Point = tuple[float, float]


@dataclass(frozen=True)
class Box:
    """Labelled object. The label is always the axis-aligned box; `poly` (corners in order) is drawn instead when set."""
    cls: str
    x0: float
    y0: float
    x1: float
    y1: float
    poly: tuple[Point, ...] | None = None


def poly_box(cls: str, poly: list[Point]) -> Box:
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    return Box(cls, min(xs), min(ys), max(xs), max(ys), tuple(poly))


def rotated_rect(cx: float, cy: float, w: float, h: float, angle: float) -> list[Point]:
    """Corners in order, the first edge along the length `w`."""
    c, s = math.cos(angle), math.sin(angle)
    return [(cx + dx * c - dy * s, cy + dx * s + dy * c) for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]


@dataclass
class Store:
    width: float  # metres of the whole sheet (sales floor + margins)
    depth: float
    boxes: list[Box] = field(default_factory=list)
    door_arcs: list[tuple[float, float, float]] = field(default_factory=list)  # hinge x, hinge y, radius
    legend: tuple[float, float, float, float] | None = None  # free area for a colour legend (never labelled)
    rooms: list[tuple[float, float, float, float]] = field(default_factory=list)  # back rooms (toilets, office): decoys only


def _side(line: tuple[Point, Point], p: Point, ref: Point) -> float:
    """Distance of p from the line, positive on the side of ref."""
    (ax, ay), (bx, by) = line
    length = math.hypot(bx - ax, by - ay)
    cross = lambda q: ((bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax)) / length  # noqa: E731
    return cross(p) if cross(ref) >= 0 else -cross(p)


def _angled_wall(start: Point, end: Point, t: float, ref: Point, rng: random.Random) -> list[Box]:
    """An angled wall as short straight pieces, each labelled with its own box (a single box would cover the room)."""
    (ax, ay), (bx, by) = start, end
    length = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / length, (by - ay) / length
    nx, ny = -uy * t, ux * t
    if _side((start, end), (ax + nx, ay + ny), ref) < 0:
        nx, ny = -nx, -ny
    pieces, pos = [], 0.0
    while pos < length:
        step = min(rng.uniform(1.5, 3.0), length - pos)
        p, q = (ax + ux * pos, ay + uy * pos), (ax + ux * (pos + step), ay + uy * (pos + step))
        pieces.append(poly_box("wall", [p, q, (q[0] + nx, q[1] + ny), (p[0] + nx, p[1] + ny)]))
        pos += step
    return pieces


def _overlaps(a: Box, b: Box, gap: float) -> bool:
    return a.x0 < b.x1 + gap and b.x0 < a.x1 + gap and a.y0 < b.y1 + gap and b.y0 < a.y1 + gap


def sample_store(rng: random.Random) -> Store:
    width = rng.uniform(25, 120)
    depth = rng.uniform(20, min(80.0, width))
    t = rng.uniform(0.15, 0.4)  # wall thickness
    margin, title = 2.0, 4.0  # title block lives in the bottom margin
    legend_w = rng.uniform(8, 14) if rng.random() < 0.35 else 0.0
    store = Store(width=width + 2 * margin + legend_w, depth=depth + 2 * margin + title)
    x0, y0, x1, y1 = margin, margin, margin + width, margin + depth
    if legend_w:
        store.legend = (x1 + 1.5, y0, x1 + legend_w, y0 + min(depth, 14.0))

    # Outer walls, sometimes with one top corner cut by an angled wall; the bottom wall gets 1 to 3 entrance gaps.
    cut = None
    if rng.random() < 0.4:
        a, b = rng.uniform(0.2, 0.55) * width, rng.uniform(0.25, 0.7) * depth
        if rng.random() < 0.5:  # top right
            start, end, top, side = (x1 - a, y0), (x1, y0 + b), Box("wall", x0, y0, x1 - a, y0 + t), Box("wall", x1 - t, y0 + b, x1, y1)
            store.boxes += [top, Box("wall", x0, y0, x0 + t, y1), side]
        else:  # top left
            start, end, top, side = (x0, y0 + b), (x0 + a, y0), Box("wall", x0 + a, y0, x1, y0 + t), Box("wall", x0, y0 + b, x0 + t, y1)
            store.boxes += [top, side, Box("wall", x1 - t, y0, x1, y1)]
        cut = (start, end)
        store.boxes += _angled_wall(start, end, t, ((x0 + x1) / 2, (y0 + y1) / 2), rng)
    else:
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

    # Back rooms (toilets, office, warehouse) in a strip along one side, behind an inner wall with a door.
    if width > 30 and rng.random() < 0.35:
        right = cut is None and rng.random() < 0.5 or cut is not None and cut[0][0] <= x0 + 1e-6
        rw = rng.uniform(4, min(12.0, width * 0.25))
        wx = x1 - rw if right else x0 + rw
        door_y = rng.uniform(y0 + depth * 0.3, y1 - depth * 0.3 - 2)
        store.boxes += [Box("wall", wx, y0, wx + t, door_y), Box("wall", wx, door_y + 1.6, wx + t, y1)]
        store.door_arcs.append((wx + t, door_y, 1.6))
        rx0, rx1 = (wx + t, x1 - t) if right else (x0 + t, wx)
        edges = sorted(rng.uniform(y0 + 3, y1 - 3) for _ in range(rng.randint(1, 3)))
        prev = y0 + t
        for ey in edges:
            if ey - prev > 2.5:
                store.boxes.append(Box("wall", rx0, ey, rx1, ey + t))
                store.rooms.append((rx0, prev, rx1, ey))
                prev = ey + t
        store.rooms.append((rx0, prev, rx1, y1 - t))
        if right:
            ix1 = wx - 1
        else:
            ix0 = wx + t + 1
    fixtures: list[Box] = []

    centre = ((x0 + x1) / 2, (y0 + y1) / 2)

    def inside(b: Box) -> bool:
        if b.x0 < ix0 or b.y0 < iy0 or b.x1 > ix1 or b.y1 > iy1:
            return False
        if cut is None:
            return True
        corners = b.poly or ((b.x0, b.y0), (b.x1, b.y0), (b.x1, b.y1), (b.x0, b.y1))
        return all(_side(cut, p, centre) >= t + 0.8 for p in corners)

    def place(b: Box, gap: float = 0.8) -> bool:
        if not inside(b) or any(_overlaps(b, f, gap) for f in fixtures):
            return False
        fixtures.append(b)
        store.boxes.append(b)
        return True

    # Cabinets along the angled wall: rotated, so their label boxes overlap each other like a real labelling would.
    if cut is not None and rng.random() < 0.7:
        cls, depth_c = rng.choice(("cold", "cold", "shelf")), rng.uniform(0.8, 1.3)
        (ax, ay), (bx_, by_) = cut
        length = math.hypot(bx_ - ax, by_ - ay)
        ux, uy = (bx_ - ax) / length, (by_ - ay) / length
        nx, ny = -uy, ux
        if _side(cut, (ax + nx, ay + ny), centre) < 0:
            nx, ny = -nx, -ny
        off, pos, unit = t + 0.3 + depth_c / 2, rng.uniform(1.5, 3.0), rng.uniform(2.0, 4.0)
        while pos + unit < length - 1.5:
            cx, cy = ax + ux * (pos + unit / 2) + nx * off, ay + uy * (pos + unit / 2) + ny * off
            b = poly_box(cls, rotated_rect(cx, cy, unit, depth_c, math.atan2(uy, ux)))
            if b.x0 >= ix0 - 0.5 and b.x1 <= ix1 + 0.5 and b.y0 >= iy0 - 0.5 and b.y1 <= iy1:
                fixtures.append(b)
                store.boxes.append(b)
            pos += unit + (0.0 if rng.random() < 0.8 else rng.uniform(0.5, 2.0))

    # Cold cabinets along the top wall (shortened if the corner is cut), sometimes a run along the left wall,
    # then a few freezer islands.
    cd = rng.uniform(0.8, 1.2)
    start = ix0 + rng.uniform(0, 3)
    run = rng.uniform(0.3, 0.8) * (ix1 - ix0)
    for _ in range(5):
        if place(Box("cold", start, iy0, min(start + run, ix1), iy0 + cd), gap=0.3) or run < 3:
            break
        start, run = start + run * 0.3, run * 0.6
    if rng.random() < 0.5:
        sd, sy = rng.uniform(0.8, 1.4), iy0 + cd + rng.uniform(1.5, 4)
        sl = rng.uniform(0.3, 0.7) * (iy1 - iy0)
        for _ in range(4):
            if place(Box(rng.choice(("cold", "shelf")), ix0, sy, ix0 + sd, min(sy + sl, iy1 - 4)), gap=0.3) or sl < 3:
                break
            sy, sl = sy + sl * 0.3, sl * 0.6
    if rng.random() < 0.4:  # a run along the right wall
        sd, sl = rng.uniform(0.7, 1.2), rng.uniform(0.3, 0.7) * (iy1 - iy0)
        sy = rng.uniform(iy0 + cd + 1, max(iy0 + cd + 1, iy1 - sl - 4))
        place(Box("cold", ix1 - sd, sy, ix1, min(sy + sl, iy1 - 4)), gap=0.3)
    for _ in range(rng.randint(0, 4)):
        w, h = rng.uniform(2, 6), rng.uniform(1, 2)
        x, y = rng.uniform(ix0, max(ix0, ix1 - w)), rng.uniform(iy0, max(iy0, iy1 - h))
        place(Box("cold", x, y, x + w, y + h))
    if rng.random() < 0.4:  # back-to-back cold islands, upright or lying
        for _ in range(rng.randint(1, 4)):
            w, h = rng.uniform(3, 9), rng.uniform(1.6, 2.6)
            if rng.random() < 0.5:
                w, h = h, w
            x, y = rng.uniform(ix0 + 2, max(ix0 + 2, ix1 - w - 2)), rng.uniform(iy0 + 3, max(iy0 + 3, iy1 - h - 6))
            place(Box("cold", x, y, x + w, y + h), gap=1.2)
    if rng.random() < 0.3:  # a group of chest freezers
        cw, ch, n = rng.uniform(1.8, 2.6), rng.uniform(0.8, 1.1), rng.randint(2, 6)
        x, y = rng.uniform(ix0 + 2, max(ix0 + 2, ix1 - 2 * cw - 2)), rng.uniform(iy0 + 3, max(iy0 + 3, iy1 - n * ch - 6))
        for k in range(n):
            place(Box("cold", x + (k % 2) * cw, y + (k // 2) * ch, x + (k % 2 + 1) * cw, y + (k // 2 + 1) * ch), gap=-0.01)

    # Checkouts: a row of lanes along the exit wall, or counters stacked in a column by the exit (sometimes angled).
    if rng.random() < 0.5:
        lanes = rng.randint(3, 20)
        lane_w, lane_h = rng.uniform(0.8, 1.5), rng.uniform(1.6, 3.0)
        pitch = lane_w + rng.uniform(1.0, 2.5)
        bx = rng.uniform(ix0, max(ix0, ix1 - lanes * pitch))
        by = iy1 - lane_h - rng.uniform(0.5, 3.0)
        for k in range(lanes):
            place(Box("checkout", bx + k * pitch, by, bx + k * pitch + lane_w, by + lane_h), gap=0.2)
    else:
        n, length, deep = rng.randint(2, 9), rng.uniform(1.6, 2.6), rng.uniform(0.8, 1.2)
        pitch = deep + rng.uniform(0.7, 2.0)
        angle = rng.choice((-1, 1)) * rng.uniform(math.radians(8), math.radians(28)) if rng.random() < 0.35 else 0.0
        left = rng.random() < 0.5
        cx = ix0 + rng.uniform(1, 4) + length / 2 if left else ix1 - rng.uniform(1, 4) - length / 2
        cy = rng.uniform((iy0 + iy1) / 2, max((iy0 + iy1) / 2, iy1 - n * pitch - 1))
        for k in range(n):
            y = cy + k * pitch
            x = cx + (k * pitch * math.sin(abs(angle)) * (1 if left else -1) if angle else 0.0)
            if angle:
                place(poly_box("checkout", rotated_rect(x, y, length, deep, angle)), gap=0.2)
            else:
                place(Box("checkout", x - length / 2, y - deep / 2, x + length / 2, y + deep / 2), gap=0.2)
        by = iy1 - rng.uniform(0.5, 3.0)

    # Rotated islands (produce tables, angled gondolas, freezer chests), placed before the gondola rows fill the floor.
    if rng.random() < 0.5:
        for _ in range(rng.randint(1, 6)):
            w, h = rng.uniform(2, 8), rng.uniform(0.9, 2.5)
            cx, cy = rng.uniform(ix0 + 3, max(ix0 + 3, ix1 - 3)), rng.uniform(iy0 + 3, max(iy0 + 3, by - 3))
            angle = rng.choice((-1, 1)) * rng.uniform(math.radians(10), math.radians(80))
            if rng.random() < 0.2:  # octagonal or hexagonal island
                r, k = rng.uniform(1.2, 2.5), rng.choice((6, 8))
                pts = [(cx + r * math.cos(2 * math.pi * j / k + math.pi / k), cy + r * math.sin(2 * math.pi * j / k + math.pi / k)) for j in range(k)]
                place(poly_box("shelf", pts), gap=0.6)
                continue
            place(poly_box(rng.choice(("shelf", "shelf", "cold")), rotated_rect(cx, cy, w, h, angle)), gap=0.6)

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
