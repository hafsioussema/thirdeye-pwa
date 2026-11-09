"""python -m ml.synth.generate --out ml/data/synth --count 4000 --seed 1"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

from .classes import CLASSES
from .draw import augment, boxes_px, render
from .layout import sample_store
from .tiles import TILE, cut_tiles

MAX_SIDE = 4096


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Synthetic CAD supermarket plans as a COCO dataset")
    parser.add_argument("--out", required=True)
    parser.add_argument("--count", type=int, default=4000)
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args(argv)
    out = Path(args.out)
    categories = [{"id": i + 1, "name": name} for i, name in enumerate(CLASSES)]
    coco = {split: {"images": [], "annotations": [], "categories": categories} for split in ("train2017", "val2017")}
    for split in coco:
        (out / split).mkdir(parents=True, exist_ok=True)
    (out / "annotations").mkdir(parents=True, exist_ok=True)
    image_id = ann_id = 0
    for i in range(args.count):
        rng = random.Random(args.seed * 100_003 + i)
        store = sample_store(rng)
        ppm = min(rng.uniform(5, 40), MAX_SIDE / max(store.width, store.depth))
        image, boxes = augment(render(store, rng, ppm), boxes_px(store, ppm), rng)
        split = "val2017" if i % 10 == 0 else "train2017"
        for tx, ty, tile, labels in cut_tiles(image, boxes):
            if not labels and rng.random() > 0.2:  # keep some empty tiles as negatives
                continue
            image_id += 1
            name = f"{i:05d}_{tx}_{ty}.jpg"
            tile.save(out / split / name, quality=rng.randint(40, 95))
            coco[split]["images"].append({"id": image_id, "file_name": name, "width": TILE, "height": TILE})
            for c, x0, y0, x1, y1 in labels:
                ann_id += 1
                coco[split]["annotations"].append({"id": ann_id, "image_id": image_id, "category_id": c + 1,
                                                   "bbox": [round(x0, 2), round(y0, 2), round(x1 - x0, 2), round(y1 - y0, 2)],
                                                   "area": round((x1 - x0) * (y1 - y0), 2), "iscrowd": 0})
    for split, data in coco.items():
        (out / "annotations" / f"instances_{split}.json").write_text(json.dumps(data))
    print(f"{len(coco['train2017']['images'])} train tiles, {len(coco['val2017']['images'])} val tiles, {ann_id} boxes")


if __name__ == "__main__":
    main()
