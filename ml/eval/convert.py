"""python -m ml.eval.convert export.json --name supermarket   ->   ml/eval/data/supermarket/{image.jpg,labels.json}"""
from __future__ import annotations

import argparse
import base64
import io
import json
import math
from pathlib import Path

from PIL import Image

from ml.synth.classes import CLASSES

TYPE_TO_CLASS = {"shelf": "shelf", "checkout": "checkout", "fridge": "cold", "freezer": "cold",
                 "wall": "wall", "column": "column", "entrance": "entrance"}


def convert(export: dict, out_dir: Path) -> dict:
    image = Image.open(io.BytesIO(base64.b64decode(export["image"].split(",", 1)[1]))).convert("RGB")
    w, h = image.size
    fw, fd = export["floor"]["width"], export["floor"]["depth"]
    to_x = lambda x: (x / fw + 0.5) * w  # noqa: E731  (the blueprint is stretched over the floor)
    to_y = lambda z: (z / fd + 0.5) * h  # noqa: E731
    r = export["region"]
    rx0, rx1 = sorted((max(0, round(to_x(r["x0"]))), min(w, round(to_x(r["x1"])))))
    ry0, ry1 = sorted((max(0, round(to_y(r["z0"]))), min(h, round(to_y(r["z1"])))))
    out_dir.mkdir(parents=True, exist_ok=True)
    image.crop((rx0, ry0, rx1, ry1)).save(out_dir / "image.jpg", quality=95)
    coco = {"images": [{"id": 1, "file_name": "image.jpg", "width": rx1 - rx0, "height": ry1 - ry0}],
            "annotations": [], "categories": [{"id": i + 1, "name": n} for i, n in enumerate(CLASSES)]}
    for o in export["objects"]:
        cls = TYPE_TO_CLASS.get(o["type"])
        if cls is None:
            continue
        c, s = math.cos(o["rotation"]), math.sin(o["rotation"])
        pts = [(o["x"] + lx * c + lz * s, o["z"] - lx * s + lz * c)
               for lx in (-o["width"] / 2, o["width"] / 2) for lz in (-o["depth"] / 2, o["depth"] / 2)]
        xs, ys = [to_x(p[0]) for p in pts], [to_y(p[1]) for p in pts]
        bx0, by0, bx1, by1 = min(xs), min(ys), max(xs), max(ys)
        cx0, cy0, cx1, cy1 = max(bx0, rx0), max(by0, ry0), min(bx1, rx1), min(by1, ry1)
        if cx1 <= cx0 or cy1 <= cy0 or (cx1 - cx0) * (cy1 - cy0) < 0.25 * (bx1 - bx0) * (by1 - by0):
            continue
        coco["annotations"].append({"id": len(coco["annotations"]) + 1, "image_id": 1, "category_id": CLASSES.index(cls) + 1,
                                    "bbox": [cx0 - rx0, cy0 - ry0, cx1 - cx0, cy1 - cy0],
                                    "area": (cx1 - cx0) * (cy1 - cy0), "iscrowd": 0})
    (out_dir / "labels.json").write_text(json.dumps(coco))
    return coco


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("export")
    parser.add_argument("--name", required=True)
    args = parser.parse_args()
    coco = convert(json.loads(Path(args.export).read_text()), Path(__file__).parent / "data" / args.name)
    print(f"{len(coco['annotations'])} labelled objects")
