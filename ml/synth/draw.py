"""Draws a Store like a CAD export: thin lines, compartments, symbols, text and noise."""
from __future__ import annotations

import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .classes import CLASS_ID
from .layout import Box, Store

PxBox = tuple[int, float, float, float, float]
WORDS = ("ALIMENTARI", "BAZAR", "FRUTTA", "CASSE", "DEPOSITO", "Entrée", "Sortie", "BOUCHERIE", "Rayon 12",
         "SURGELATI", "LATTICINI", "UFFICI", "WC", "Réserve", "Promo", "A-12", "B-03")


def _font(rng: random.Random, size: int) -> ImageFont.ImageFont:
    return ImageFont.load_default(size=max(8, size))


def boxes_px(store: Store, ppm: float) -> list[PxBox]:
    w, h = round(store.width * ppm), round(store.depth * ppm)
    out: list[PxBox] = []
    for b in store.boxes:
        x0, y0 = max(0.0, b.x0 * ppm), max(0.0, b.y0 * ppm)
        x1, y1 = min(float(w), b.x1 * ppm), min(float(h), b.y1 * ppm)
        if x1 - x0 >= 1 and y1 - y0 >= 1:
            out.append((CLASS_ID[b.cls], x0, y0, x1, y1))
    return out


# Fill colours seen on coloured store plans (department legends). Classes never own a colour: each plan draws its
# shelf and cold colours from this pool, so the model has to read shape and context, not hue.
PALETTE = ((245, 230, 30), (250, 205, 60), (220, 140, 190), (150, 0, 10), (160, 210, 210), (70, 110, 190),
           (100, 150, 200), (10, 100, 60), (130, 80, 30), (200, 150, 100), (120, 190, 90), (240, 150, 60),
           (190, 160, 220), (90, 200, 230), (230, 90, 80), (170, 170, 170))
SHELF_WORDS = ("BREAD, PASTAS", "CANNED FOODS", "CEREALS", "TOILETRIES", "Epicerie", "Boissons", "SNACKS", "Hygiene", "BAZAR")
COLD_WORDS = ("FRIGO", "SURGELES", "froid", "LAIT", "frozen", "-18", "+4", "chilled")
LEGEND = ("dairy", "fresh meat", "refrigerators", "frozen food", "fresh fish", "produce", "bakery", "groceries",
          "wine/spirits", "Surgeles", "Epicerie", "Boissons", "Fruits et legumes", "Cremerie", "Hygiene")


def _darker(c, k=0.55):
    return tuple(int(v * k) for v in c)


def render(store: Store, rng: random.Random, ppm: float) -> Image.Image:
    size = (round(store.width * ppm), round(store.depth * ppm))
    coloured = rng.random() < 0.55
    paper = (255, 255, 255) if coloured else rng.choice([(255, 255, 255), (250, 247, 238), (242, 242, 242)])
    ink = rng.choice([(0, 0, 0), (35, 35, 35), (90, 90, 90)])
    lw = rng.choice([1, 1, 2, 3])
    image = Image.new("RGB", size, paper)
    d = ImageDraw.Draw(image)
    px = lambda v: round(v * ppm)  # noqa: E731

    pools: dict[str, list] = {}
    if coloured:
        colours = rng.sample(PALETTE, len(PALETTE))
        n_shelf, n_cold = rng.randint(1, 4), rng.randint(1, 3)
        pools = {"shelf": colours[:n_shelf], "cold": colours[n_shelf:n_shelf + n_cold],
                 "checkout": [rng.choice(((255, 255, 255), paper, colours[-1]))]}
    if coloured or rng.random() < 0.3:
        _zones(d, store, rng, ppm, always=not coloured)
    rounded = rng.random() < (0.5 if coloured else 0.15)
    wall_fill = coloured or rng.random() < 0.6
    wall_ink = ink if rng.random() < 0.7 else (rng.randint(100, 150),) * 3  # some CAD exports draw walls in grey
    checkout_style = rng.choice(("block", "seat", "seat", "rounded"))
    checkout_grey = not coloured and rng.random() < 0.3
    column_fill = rng.choice(((230, 20, 20), (255, 0, 0), (200, 40, 40), (60, 60, 200))) if rng.random() < 0.15 else ink
    shelf_text = rng.random() < 0.3

    def fill_for(b: Box):
        return rng.choice(pools[b.cls]) if b.cls in pools else None

    def rect(b: Box, fill=None, width=lw, outline=None):
        d.rectangle([px(b.x0), px(b.y0), max(px(b.x0), px(b.x1) - 1), max(px(b.y0), px(b.y1) - 1)],
                    outline=outline or ink, fill=fill, width=width)

    def poly(points, fill=None, outline=None, width=1):
        d.polygon([(px(x), px(y)) for x, y in points], fill=fill, outline=outline or ink, width=width)

    def compartments(points, step, line, both=False):
        # points: rectangle corners in order, first edge along the length
        if len(points) != 4:
            return
        (ax, ay), (bx, by), (cx, cy), (qx, qy) = points
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        n = int(length / step)
        for k in range(1, n):
            f = k / n
            d.line([px(ax + (bx - ax) * f), px(ay + (by - ay) * f), px(qx + (cx - qx) * f), px(qy + (cy - qy) * f)], fill=line, width=1)
        if both:
            d.line([px((ax + qx) / 2), px((ay + qy) / 2), px((bx + cx) / 2), px((by + cy) / 2)], fill=line, width=1)

    def corners(b: Box):
        if b.poly:
            return list(b.poly)
        if (b.x1 - b.x0) >= (b.y1 - b.y0):
            return [(b.x0, b.y0), (b.x1, b.y0), (b.x1, b.y1), (b.x0, b.y1)]
        return [(b.x0, b.y0), (b.x0, b.y1), (b.x1, b.y1), (b.x1, b.y0)]

    for b in store.boxes:
        fill = fill_for(b)
        line = _darker(fill) if fill else ink
        if b.cls == "wall":
            if b.poly:
                poly(b.poly, fill=wall_ink, outline=wall_ink)
            elif wall_fill:
                rect(b, fill=wall_ink, outline=wall_ink)
            else:
                rect(b, outline=wall_ink)
        elif b.cls == "shelf":
            if b.poly:
                poly(b.poly, fill=fill, outline=line)
            elif rounded and min(b.x1 - b.x0, b.y1 - b.y0) * ppm >= 6:
                d.rounded_rectangle([px(b.x0), px(b.y0), px(b.x1) - 1, px(b.y1) - 1], radius=px(min(b.x1 - b.x0, b.y1 - b.y0) / 2),
                                    fill=fill, outline=line, width=1 if fill else lw)
            else:
                rect(b, fill=fill, outline=line, width=1 if fill else lw)
            compartments(corners(b), rng.uniform(1.0, 1.33), line, both=rng.random() < 0.5)
            short = min(b.x1 - b.x0, b.y1 - b.y0)
            if shelf_text and not b.poly and short * ppm >= 10 and (b.x1 - b.x0) > (b.y1 - b.y0):
                d.text((px(b.x0 + 0.5), px(b.y0 + short * 0.1)), rng.choice(SHELF_WORDS), fill=ink, font=_font(rng, int(min(short * ppm * 0.45, 22))))
        elif b.cls == "checkout":
            _checkout(d, corners(b), checkout_style, fill or ((205, 205, 205) if checkout_grey else None), ink, ppm, rng)
        elif b.cls == "cold":
            if b.poly:
                poly(b.poly, fill=fill, outline=line)
                compartments(b.poly, rng.uniform(1.0, 2.0), line, both=rng.random() < 0.5)
                continue
            rect(b, fill=fill, outline=line, width=1 if fill else lw)
            inset = 0.15
            d.rectangle([px(b.x0 + inset), px(b.y0 + inset), px(b.x1 - inset), px(b.y1 - inset)], outline=line, width=1)
            short = min(b.x1 - b.x0, b.y1 - b.y0)
            if short > 1.5 and rng.random() < 0.7:  # back-to-back island: a spine down the middle
                (ax, ay), (bx_, by_), (cx, cy), (qx, qy) = corners(b)
                d.line([px((ax + qx) / 2), px((ay + qy) / 2), px((bx_ + cx) / 2), px((by_ + cy) / 2)], fill=line, width=max(1, lw))
                if fill and pools.get("shelf") and rng.random() < 0.4:  # shelf end caps, not part of the cabinet
                    cap = rng.choice(pools["shelf"])
                    if b.x1 - b.x0 >= b.y1 - b.y0:
                        for x in (b.x0 - 0.5, b.x1):
                            if _free(store, x, b.y0, x + 0.5, b.y1, b):
                                d.rectangle([px(x), px(b.y0), px(x + 0.5), px(b.y1)], fill=cap, outline=_darker(cap))
                    else:
                        for y in (b.y0 - 0.5, b.y1):
                            if _free(store, b.x0, y, b.x1, y + 0.5, b):
                                d.rectangle([px(b.x0), px(y), px(b.x1), px(y + 0.5)], fill=cap, outline=_darker(cap))
            if rng.random() < 0.25 and short * ppm > 14:
                d.text((px(b.x0 + 0.3), px(b.y0 + 0.2)), rng.choice(COLD_WORDS), fill=line, font=_font(rng, int(min(short * ppm * 0.4, 20))))
            elif rng.random() < 0.3:  # glass door swings along the front
                (ax, ay), (bx_, by_), _, (qx, qy) = corners(b)
                n = max(1, int(((bx_ - ax) ** 2 + (by_ - ay) ** 2) ** 0.5 / 0.8))
                for k in range(n):
                    f0, f1 = k / n, (k + 0.6) / n
                    d.line([px(ax + (bx_ - ax) * f0), px(ay + (by_ - ay) * f0), px(ax + (bx_ - ax) * f1 + (qx - ax) * 0.4), px(ay + (by_ - ay) * f1 + (qy - ay) * 0.4)], fill=line, width=1)
            if fill and rng.random() < 0.6:
                compartments(corners(b), rng.uniform(1.0, 2.0), line)
            elif rng.random() < 0.4:
                x = b.x0 + 0.4
                while x < b.x1:
                    d.line([px(x), px(b.y0), px(x - 0.4), px(b.y1)], fill=line, width=1)
                    x += 0.4
        elif b.cls == "column":
            style = rng.random()
            if column_fill != ink:
                rect(b, fill=column_fill, outline=column_fill)
            elif style < (0.85 if coloured else 0.5):
                rect(b, fill=ink)
            elif style < 0.9:
                rect(b)
                d.line([px(b.x0), px(b.y0), px(b.x1), px(b.y1)], fill=ink, width=1)
                d.line([px(b.x0), px(b.y1), px(b.x1), px(b.y0)], fill=ink, width=1)
            else:
                d.ellipse([px(b.x0), px(b.y0), px(b.x1), px(b.y1)], outline=ink, width=lw)
        # entrances are gaps: nothing drawn

    for hx, hy, r in store.door_arcs:
        d.arc([px(hx - r), px(hy - r), px(hx + r), px(hy + r)], 270, 360, fill=ink, width=1)
        d.line([px(hx), px(hy), px(hx), px(hy - r)], fill=ink, width=1)

    _distractors(d, store, rng, ppm, ink, paper)
    _symbols(d, store, rng, ppm, ink, coloured)
    if coloured:
        _colour_decoys(d, store, rng, ppm, ink, [c for pool in pools.values() for c in pool])
    if store.legend:
        _legend(d, store.legend, rng, ppm, ink, [c for pool in pools.values() for c in pool] if coloured else [])
    return image


def _zones(d: ImageDraw.ImageDraw, store: Store, rng: random.Random, ppm: float, always: bool = False) -> None:
    """Pastel department tints behind the fixtures, from faint to strong (functional-area plans)."""
    px = lambda v: round(v * ppm)  # noqa: E731
    for _ in range(rng.randint(1 if always else 0, 5) if always or rng.random() < 0.35 else 0):
        w, h = rng.uniform(5, store.width * 0.6), rng.uniform(4, store.depth * 0.6)
        x, y = rng.uniform(0, store.width - w), rng.uniform(0, store.depth - h)
        base, k = rng.choice(PALETTE), rng.uniform(0.15, 0.45)
        d.rectangle([px(x), px(y), px(x + w), px(y + h)], fill=tuple(int(k * c + (1 - k) * 255) for c in base))


def _free(store: Store, x0: float, y0: float, x1: float, y1: float, ignore: Box | None = None) -> bool:
    return not any(x0 < b.x1 and b.x0 < x1 and y0 < b.y1 and b.y0 < y1 for b in store.boxes if b is not ignore)


def _checkout(d: ImageDraw.ImageDraw, pts, style: str, fill, ink, ppm: float, rng: random.Random) -> None:
    """A checkout in its own frame (s along the counter, t across it): belt, till, bagging end and cashier seat."""
    (ax, ay), (bx, by), _, (qx, qy) = pts
    at = lambda s, t: (round((ax + (bx - ax) * s + (qx - ax) * t) * ppm), round((ay + (by - ay) * s + (qy - ay) * t) * ppm))  # noqa: E731
    box = lambda s0, t0, s1, t1, **kw: d.polygon([at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)], **kw)  # noqa: E731
    if style == "block":
        box(0, 0, 1, 1, fill=fill, outline=ink, width=1)
        box(0.05, 0.15, 0.45, 0.85, outline=ink, width=1)
        box(0.7, 0.2, 0.9, 0.5, outline=ink, width=1)
        return
    belt_t = rng.uniform(0.45, 0.65)
    if style == "rounded":  # rounded bagging end, as on many CAD blocks
        arc = [at(0.08 * (1 - math.sin(a * math.pi / 8)), belt_t / 2 - belt_t / 2 * math.cos(a * math.pi / 8)) for a in range(9)]
        d.polygon(arc + [at(1, belt_t), at(1, 0)], fill=fill, outline=ink, width=1)
    else:
        box(0, 0, 1, belt_t, fill=fill, outline=ink, width=1)
    for s in (0.18, 0.36):
        d.line([at(s, 0), at(s, belt_t)], fill=ink, width=1)
    box(0.55, 0.08, 0.72, belt_t - 0.08, outline=ink, width=1)  # till
    box(0.5, belt_t, 0.85, 1, fill=fill, outline=ink, width=1)  # cashier seat
    if rng.random() < 0.5:
        box(0.75, belt_t, 1, 1, outline=ink, width=1)


def _colour_decoys(d: ImageDraw.ImageDraw, store: Store, rng: random.Random, ppm: float, ink, colours) -> None:
    """Round promo tables and coloured symbols: filled like fixtures but never labelled."""
    px = lambda v: round(v * ppm)  # noqa: E731
    for _ in range(rng.randint(0, 8)):
        r = rng.uniform(0.4, 0.9)
        x, y = rng.uniform(r, store.width - r), rng.uniform(r, store.depth - r)
        if _free(store, x - r - 0.3, y - r - 0.3, x + r + 0.3, y + r + 0.3):
            fill = rng.choice(colours) if colours else None
            d.ellipse([px(x - r), px(y - r), px(x + r), px(y + r)], fill=fill, outline=_darker(fill) if fill else ink, width=1)


def _legend(d: ImageDraw.ImageDraw, area, rng: random.Random, ppm: float, ink, colours) -> None:
    px = lambda v: round(v * ppm)  # noqa: E731
    x0, y0, x1, y1 = area
    sw = rng.uniform(0.8, 1.4)
    text_px = int(min(max(0.6 * ppm, 10), 48))
    y = y0
    for word in rng.sample(LEGEND, rng.randint(3, min(9, len(LEGEND)))):
        if y + sw > y1:
            break
        fill = rng.choice(colours) if colours else None
        d.rectangle([px(x0), px(y), px(x0 + sw), px(y + sw)], fill=fill, outline=ink if not colours or rng.random() < 0.4 else fill, width=1)
        if not colours and rng.random() < 0.5:
            d.line([px(x0), px(y + sw), px(x0 + sw), px(y)], fill=ink, width=1)
        d.text((px(x0 + sw + 0.6), px(y + sw * 0.15)), word, fill=ink, font=_font(rng, text_px))
        y += sw * rng.uniform(1.4, 1.8)


def _distractors(d: ImageDraw.ImageDraw, store: Store, rng: random.Random, ppm: float, ink, paper) -> None:
    px = lambda v: round(v * ppm)  # noqa: E731
    text_px = int(min(max(0.6 * ppm, 10), 48))
    for _ in range(rng.randint(5, 30)):
        x, y = rng.uniform(0, store.width - 3), rng.uniform(0, store.depth - 1)
        d.text((px(x), px(y)), rng.choice(WORDS), fill=ink, font=_font(rng, rng.randint(text_px // 2, text_px)))
    # dimension line in the top margin
    top = 1.0
    d.line([px(2), px(top), px(store.width - 2), px(top)], fill=ink, width=1)
    for x in (2, store.width - 2):
        d.line([px(x), px(top - 0.4), px(x), px(top + 0.4)], fill=ink, width=1)
    d.text((px(store.width / 2), px(top - 0.9)), f"{store.width - 4:.2f}", fill=ink, font=_font(rng, text_px))
    # hatching patches
    for _ in range(rng.randint(0, 4)):
        w, h = rng.uniform(2, 8), rng.uniform(2, 6)
        x, y = rng.uniform(0, store.width - w), rng.uniform(0, store.depth - h)
        step = rng.uniform(0.25, 0.5)
        yy = y
        while yy < y + h:
            d.line([px(x), px(yy), px(x + w), px(yy)], fill=ink, width=1)
            yy += step
    # trolleys and plants
    for _ in range(rng.randint(0, 12)):
        x, y = rng.uniform(0, store.width - 1), rng.uniform(0, store.depth - 1)
        if rng.random() < 0.5:
            d.rectangle([px(x), px(y), px(x + 0.6), px(y + 0.4)], outline=ink, width=1)
            d.ellipse([px(x), px(y + 0.45), px(x + 0.15), px(y + 0.6)], outline=ink, width=1)
        else:
            d.ellipse([px(x), px(y), px(x + 0.8), px(y + 0.8)], outline=ink, width=1)
            d.line([px(x + 0.4), px(y), px(x + 0.4), px(y + 0.8)], fill=ink, width=1)
    # title block and watermark
    d.rectangle([px(store.width - 16), px(store.depth - 3.5), px(store.width - 1), px(store.depth - 0.5)], outline=ink, width=1)
    d.text((px(store.width - 15.5), px(store.depth - 3.2)), "PIANTA IPERMERCATO", fill=ink, font=_font(rng, text_px))
    d.text((px(store.width - 15.5), px(store.depth - 1.6)), "SCALA 1:100", fill=ink, font=_font(rng, text_px // 2))
    if rng.random() < 0.4:
        light = tuple(int(0.7 * p + 0.3 * i) for p, i in zip(paper, ink))
        d.text((px(store.width * 0.3), px(store.depth * 0.45)), "freecadfloorplans.com", fill=light, font=_font(rng, text_px * 2))


def _symbols(d: ImageDraw.ImageDraw, store: Store, rng: random.Random, ppm: float, ink, coloured: bool) -> None:
    """Things real plans draw that are never labelled: people, trolley rows, escalators, stairs, route arrows,
    numbered markers and back-room fixtures. Most sit in free floor; arrows and markers cross anything."""
    px = lambda v: round(v * ppm)  # noqa: E731

    def spot(w, h, tries=20):
        for _ in range(tries):
            x, y = rng.uniform(0, max(0.1, store.width - w)), rng.uniform(0, max(0.1, store.depth - h))
            if _free(store, x - 0.2, y - 0.2, x + w + 0.2, y + h + 0.2):
                return x, y
        return None

    def person(x, y, r):  # seen from above: shoulders and head
        d.ellipse([px(x - r), px(y - r * 0.55), px(x + r), px(y + r * 0.55)], outline=ink, width=1)
        d.ellipse([px(x - r * 0.4), px(y - r * 0.4), px(x + r * 0.4), px(y + r * 0.4)], outline=ink, width=1)

    for _ in range(rng.randint(0, 14)):
        if (p := spot(0.6, 0.6)):
            person(p[0] + 0.3, p[1] + 0.3, rng.uniform(0.22, 0.32))
    for b in store.boxes:  # cashiers next to some checkouts
        if b.cls == "checkout" and rng.random() < 0.3:
            x = b.x0 - 0.35 if rng.random() < 0.5 else b.x1 + 0.35
            if _free(store, x - 0.3, b.y0, x + 0.3, b.y1):
                person(x, (b.y0 + b.y1) / 2, 0.25)

    tcol = rng.choice(((110, 170, 40), (90, 90, 90), ink)) if coloured or rng.random() < 0.3 else ink
    for _ in range(rng.randint(0, 3)):  # trolley parking: nested trolleys in rows
        n, tw, tl = rng.randint(3, 8), rng.uniform(0.5, 0.6), rng.uniform(0.8, 1.0)
        step = tl * rng.uniform(0.35, 0.5)
        if not (p := spot(step * n + tl, tw * 2.4)):
            continue
        for row in range(rng.randint(1, 2)):
            for k in range(n):
                x, y = p[0] + k * step, p[1] + row * tw * 1.2
                d.polygon([(px(x), px(y)), (px(x + tl), px(y + tw * 0.1)), (px(x + tl), px(y + tw * 0.9)), (px(x), px(y + tw))],
                          outline=tcol, fill=tcol if tcol != ink and rng.random() < 0.5 else None, width=1)
                d.line([px(x + tl * 0.3), px(y + tw * 0.2), px(x + tl * 0.3), px(y + tw * 0.8)], fill=_darker(tcol) if tcol != ink else ink, width=1)

    for _ in range(rng.randint(0, 2) if rng.random() < 0.4 else 0):  # escalators and stairs
        w, h = rng.uniform(1.2, 2.0), rng.uniform(5, 12)
        if rng.random() < 0.5:
            w, h = h, w
        if not (p := spot(w, h)):
            continue
        x, y = p
        d.rectangle([px(x), px(y), px(x + w), px(y + h)], outline=ink, width=1)
        long_x = w > h
        step = rng.uniform(0.25, 0.4)
        pos = step
        while pos < (w if long_x else h):
            if long_x:
                d.line([px(x + pos), px(y), px(x + pos), px(y + h)], fill=ink, width=1)
            else:
                d.line([px(x), px(y + pos), px(x + w), px(y + pos)], fill=ink, width=1)
            pos += step
        if rng.random() < 0.5:  # break line or direction arrow
            d.line([px(x), px(y + h), px(x + w), px(y)], fill=ink, width=1)

    if rng.random() < 0.3:  # customer route arrows over the floor
        colour = rng.choice(((50, 100, 200), (40, 80, 180), (200, 60, 60), (40, 140, 60)))
        width = max(2, px(rng.uniform(0.12, 0.3)))
        for _ in range(rng.randint(3, 12)):
            x, y = rng.uniform(2, store.width - 4), rng.uniform(2, store.depth - 4)
            ang, length, bend = rng.uniform(0, 2 * math.pi), rng.uniform(1.5, 4), rng.uniform(-0.6, 0.6)
            pts = []
            for k in range(8):
                a = ang + bend * k / 7
                x, y = x + math.cos(a) * length / 7, y + math.sin(a) * length / 7
                pts.append((px(x), px(y)))
            d.line(pts, fill=colour, width=width, joint="curve")
            a = ang + bend
            head = width * 2.5
            tip = pts[-1]
            d.polygon([tip, (tip[0] - head * math.cos(a - 0.5), tip[1] - head * math.sin(a - 0.5)),
                       (tip[0] - head * math.cos(a + 0.5), tip[1] - head * math.sin(a + 0.5))], fill=colour)

    if rng.random() < 0.25:  # numbered markers
        text_px = int(min(max(0.5 * ppm, 10), 40))
        for n in range(1, rng.randint(3, 9)):
            x, y, r = rng.uniform(2, store.width - 2), rng.uniform(2, store.depth - 2), rng.uniform(0.4, 0.7)
            d.ellipse([px(x - r), px(y - r), px(x + r), px(y + r)], outline=ink, fill=(255, 255, 255), width=max(1, px(0.08)))
            d.text((px(x - r * 0.4), px(y - r * 0.6)), str(n), fill=ink, font=_font(rng, text_px))

    for rx0, ry0, rx1, ry1 in store.rooms:  # toilets, a desk, a door swing
        kind = rng.random()
        if kind < 0.5:
            for k in range(rng.randint(1, 3)):
                x, y = rx0 + 0.3 + k * 1.0, ry0 + 0.3
                if x + 0.6 < rx1 and y + 0.8 < ry1:
                    d.rectangle([px(x), px(y), px(x + 0.5), px(y + 0.2)], outline=ink, width=1)
                    d.ellipse([px(x + 0.05), px(y + 0.2), px(x + 0.45), px(y + 0.75)], outline=ink, width=1)
        elif kind < 0.8 and rx1 - rx0 > 2 and ry1 - ry0 > 2:
            x, y = rx0 + 0.5, ry0 + 0.5
            d.rectangle([px(x), px(y), px(x + 1.4), px(y + 0.7)], outline=ink, width=1)
            d.ellipse([px(x + 0.45), px(y + 0.8), px(x + 0.95), px(y + 1.3)], outline=ink, width=1)
        r = min(0.9, (ry1 - ry0) / 2)
        d.arc([px(rx0 - r), px(ry1 - 2 * r), px(rx0 + r), px(ry1)], 270, 360, fill=ink, width=1)


def augment(image: Image.Image, boxes: list[PxBox], rng: random.Random, rotate: int | None = None) -> tuple[Image.Image, list[PxBox]]:
    angle = rotate if rotate is not None else rng.choice([0, 0, 90, 180, 270])
    w, h = image.size
    if angle == 90:  # counter-clockwise: (x, y) -> (y, w - x)
        image = image.transpose(Image.Transpose.ROTATE_90)
        boxes = [(c, y0, w - x1, y1, w - x0) for c, x0, y0, x1, y1 in boxes]
    elif angle == 180:
        image = image.transpose(Image.Transpose.ROTATE_180)
        boxes = [(c, w - x1, h - y1, w - x0, h - y0) for c, x0, y0, x1, y1 in boxes]
    elif angle == 270:  # clockwise: (x, y) -> (h - y, x)
        image = image.transpose(Image.Transpose.ROTATE_270)
        boxes = [(c, h - y1, x0, h - y0, x1) for c, x0, y0, x1, y1 in boxes]
    if rotate is None:
        if rng.random() < 0.3:
            image = image.filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 1.0)))
        if rng.random() < 0.3:
            noisy = np.asarray(image).astype(np.float32) + np.random.default_rng(rng.randint(0, 2**31)).normal(0, rng.uniform(2, 8), (image.height, image.width, 3))
            image = Image.fromarray(np.clip(noisy, 0, 255).astype(np.uint8))
    return image, boxes
