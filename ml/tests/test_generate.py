import json

from PIL import Image

from ml.synth.generate import main
from ml.synth.tiles import cut_tiles, tile_origins


def test_tile_origins_cover_the_image_with_overlap():
    assert tile_origins(640) == [0]
    assert tile_origins(500) == [0]
    assert tile_origins(1000) == [0, 360]
    assert tile_origins(2000) == [0, 512, 1024, 1360]


def test_boxes_are_cut_per_tile():
    image = Image.new("RGB", (1000, 700), "white")
    tiles = {(tx, ty): boxes for tx, ty, _, boxes in cut_tiles(image, [(1, 100, 100, 200, 150)])}
    assert tiles[(0, 0)] == [(1, 100, 100, 200, 150)]
    assert tiles[(360, 0)] == []
    tile_images = [img for _, _, img, _ in cut_tiles(image, [])]
    assert all(img.size == (640, 640) for img in tile_images)


def test_generate_writes_a_coco_dataset(tmp_path):
    main(["--out", str(tmp_path), "--count", "3", "--seed", "1"])
    train = json.loads((tmp_path / "annotations" / "instances_train2017.json").read_text())
    val = json.loads((tmp_path / "annotations" / "instances_val2017.json").read_text())
    assert [c["name"] for c in train["categories"]] == ["shelf", "checkout", "cold", "wall", "column", "entrance"]
    assert train["images"] and val["images"] and train["annotations"]
    for ann in train["annotations"]:
        x, y, w, h = ann["bbox"]
        assert 0 <= x and 0 <= y and x + w <= 640.01 and y + h <= 640.01 and w > 0 and h > 0
        assert 1 <= ann["category_id"] <= 6
    assert all((tmp_path / "train2017" / img["file_name"]).exists() for img in train["images"])
