import random

import numpy as np
from PIL import Image

from ml.synth.draw import augment, boxes_px, render
from ml.synth.layout import sample_store


def test_render_size_and_ink():
    store = sample_store(random.Random(2))
    image = render(store, random.Random(2), ppm=10)
    assert image.size == (round(store.width * 10), round(store.depth * 10))
    gray = np.asarray(image.convert("L"))
    assert (gray < 128).mean() > 0.005  # something is drawn


def test_pixel_boxes_stay_inside_the_image():
    store = sample_store(random.Random(3))
    image = render(store, random.Random(3), ppm=12)
    for cls, x0, y0, x1, y1 in boxes_px(store, 12):
        assert 0 <= cls < 6
        assert 0 <= x0 < x1 <= image.width and 0 <= y0 < y1 <= image.height


def test_rotation_moves_boxes_with_the_image():
    image = Image.new("RGB", (100, 80), "white")
    rotated, boxes = augment(image, [(0, 10, 20, 30, 60)], random.Random(0), rotate=90)
    assert rotated.size == (80, 100)
    cls, x0, y0, x1, y1 = boxes[0]
    assert (cls, x0, y0, x1, y1) == (0, 20, 70, 60, 90)
    _, boxes180 = augment(image, [(0, 10, 20, 30, 60)], random.Random(0), rotate=180)
    assert boxes180[0] == (0, 70, 20, 90, 60)
    _, boxes270 = augment(image, [(0, 10, 20, 30, 60)], random.Random(0), rotate=270)
    assert boxes270[0] == (0, 20, 10, 60, 30)


def test_same_seed_same_drawing():
    store = sample_store(random.Random(4))
    a = np.asarray(render(store, random.Random(9), ppm=8))
    b = np.asarray(render(store, random.Random(9), ppm=8))
    assert (a == b).all()


def test_plans_come_in_line_and_colour_styles():
    styles = set()
    for seed in range(12):
        store = sample_store(random.Random(seed))
        rgb = np.asarray(render(store, random.Random(seed), ppm=6)).astype(int)
        saturation = (rgb.max(axis=2) - rgb.min(axis=2)) > 60
        styles.add(bool(saturation.mean() > 0.002))
    assert styles == {True, False}


def test_decoys_add_ink_but_never_labels():
    store = sample_store(random.Random(21))
    before = list(store.boxes)
    render(store, random.Random(21), ppm=10)
    assert store.boxes == before
