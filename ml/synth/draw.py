"""Draws a Store like a CAD export: thin lines, compartments, symbols, text and noise."""
from __future__ import annotations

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


def render(store: Store, rng: random.Random, ppm: float) -> Image.Image:
    size = (round(store.width * ppm), round(store.depth * ppm))
    paper = rng.choice([(255, 255, 255), (250, 247, 238), (242, 242, 242)])
    ink = rng.choice([(0, 0, 0), (35, 35, 35), (90, 90, 90)])
    lw = rng.choice([1, 1, 2, 3])
    image = Image.new("RGB", size, paper)
    d = ImageDraw.Draw(image)
    px = lambda v: round(v * ppm)  # noqa: E731

    def rect(b: Box, fill=None, width=lw):
        d.rectangle([px(b.x0), px(b.y0), max(px(b.x0), px(b.x1) - 1), max(px(b.y0), px(b.y1) - 1)], outline=ink, fill=fill, width=width)

    for b in store.boxes:
        if b.cls == "wall":
            if rng.random() < 0.6:
                rect(b, fill=ink)
            else:
                rect(b)
        elif b.cls == "shelf":
            rect(b)
            horizontal = (b.x1 - b.x0) >= (b.y1 - b.y0)
            step = rng.uniform(1.0, 1.33)
            if horizontal:
                x = b.x0 + step
                while x < b.x1 - 0.2:
                    d.line([px(x), px(b.y0), px(x), px(b.y1)], fill=ink, width=1)
                    x += step
                if rng.random() < 0.5:
                    mid = (b.y0 + b.y1) / 2
                    d.line([px(b.x0), px(mid), px(b.x1), px(mid)], fill=ink, width=1)
            else:
                y = b.y0 + step
                while y < b.y1 - 0.2:
                    d.line([px(b.x0), px(y), px(b.x1), px(y)], fill=ink, width=1)
                    y += step
        elif b.cls == "checkout":
            rect(b)
            belt = Box("checkout", b.x0 + 0.15, b.y0 + 0.2, b.x0 + (b.x1 - b.x0) * 0.45, b.y1 - 0.2)
            rect(belt, width=1)
            till = Box("checkout", b.x1 - 0.5, b.y0 + 0.3, b.x1 - 0.15, b.y0 + 0.65)
            rect(till, width=1)
        elif b.cls == "cold":
            rect(b)
            inset = 0.15
            d.rectangle([px(b.x0 + inset), px(b.y0 + inset), px(b.x1 - inset), px(b.y1 - inset)], outline=ink, width=1)
            if rng.random() < 0.4:
                x = b.x0 + 0.4
                while x < b.x1:
                    d.line([px(x), px(b.y0), px(x - 0.4), px(b.y1)], fill=ink, width=1)
                    x += 0.4
        elif b.cls == "column":
            style = rng.random()
            if style < 0.5:
                rect(b, fill=ink)
            elif style < 0.8:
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
    return image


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
