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


def test_angled_walls_are_labelled_as_short_pieces():
    pieces = [b for seed in range(40) for b in sample_store(random.Random(seed)).boxes if b.cls == "wall" and b.poly]
    assert pieces, "some stores have an angled corner"
    for b in pieces:
        assert (b.x1 - b.x0) <= 3.5 and (b.y1 - b.y0) <= 3.5  # one box per piece, never one box over the room


def test_rotated_fixtures_are_labelled_by_their_bounds():
    rotated = [b for seed in range(40) for b in sample_store(random.Random(seed)).boxes if b.cls != "wall" and b.poly]
    assert {b.cls for b in rotated} >= {"shelf", "cold"}
    for b in rotated:
        assert min(x for x, _ in b.poly) == b.x0 and max(y for _, y in b.poly) == b.y1


def test_checkouts_come_as_lane_rows_and_stacked_counters():
    shapes = set()
    for seed in range(40):
        boxes = [b for b in sample_store(random.Random(seed)).boxes if b.cls == "checkout"]
        if boxes:
            b = boxes[0]
            shapes.add("rotated" if b.poly else "lane" if b.y1 - b.y0 > b.x1 - b.x0 else "counter")
    assert shapes == {"lane", "counter", "rotated"}


def test_back_rooms_sit_behind_labelled_walls_and_hold_no_fixtures():
    stores = [s for s in (sample_store(random.Random(seed)) for seed in range(40)) if s.rooms]
    assert stores
    for store in stores:
        for rx0, ry0, rx1, ry1 in store.rooms:
            for b in store.boxes:
                if b.cls in ("shelf", "cold", "checkout"):
                    assert b.x1 <= rx0 or b.x0 >= rx1 or b.y1 <= ry0 or b.y0 >= ry1


def test_cold_cabinets_include_islands_and_chest_freezer_groups():
    wide = 0
    for seed in range(40):
        for b in sample_store(random.Random(seed)).boxes:
            if b.cls == "cold" and not b.poly and min(b.x1 - b.x0, b.y1 - b.y0) > 1.5:
                wide += 1
    assert wide >= 10
