import random

from ml.synth.classes import CLASSES, CLASS_ID
from ml.synth.layout import sample_store


def test_class_order_is_fixed():
    assert CLASSES == ("shelf", "checkout", "cold", "wall", "column", "entrance")
    assert CLASS_ID["entrance"] == 5


def test_same_seed_same_store():
    assert sample_store(random.Random(5)) == sample_store(random.Random(5))


def test_boxes_are_inside_the_sheet_and_valid():
    for seed in range(25):
        store = sample_store(random.Random(seed))
        for b in store.boxes:
            assert b.cls in CLASSES
            assert 0 <= b.x0 < b.x1 <= store.width
            assert 0 <= b.y0 < b.y1 <= store.depth


def test_every_class_appears_across_stores():
    seen = set()
    for seed in range(30):
        seen |= {b.cls for b in sample_store(random.Random(seed)).boxes}
    assert seen == set(CLASSES)


def test_fixtures_do_not_overlap_each_other():
    store = sample_store(random.Random(11))
    fixtures = [b for b in store.boxes if b.cls not in ("wall", "entrance")]
    for i, a in enumerate(fixtures):
        for b in fixtures[i + 1:]:
            assert not (a.x0 < b.x1 and b.x0 < a.x1 and a.y0 < b.y1 and b.y0 < a.y1)
