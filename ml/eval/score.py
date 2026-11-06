"""python -m ml.eval.score --model plan-detector.onnx --data ml/eval/data --gate"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from ml.synth.classes import CLASSES
from ml.synth.tiles import PAD, TILE, tile_origins

Box4 = tuple[float, float, float, float]
GATE = {"shelf": 0.6, "checkout": 0.6}


def iou(a: Box4, b: Box4) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def match(gt: list[Box4], dets: list[tuple[float, Box4]], threshold: float = 0.5) -> list[tuple[float, bool]]:
    used, out = set(), []
    for score, box in sorted(dets, key=lambda d: -d[0]):
        best, best_iou = None, threshold
        for i, g in enumerate(gt):
            v = iou(box, g)
            if i not in used and v >= best_iou:
                best, best_iou = i, v
        if best is not None:
            used.add(best)
        out.append((score, best is not None))
    return out


def average_precision(dets: list[tuple[float, bool]], n_gt: int) -> float:
    if n_gt == 0 or not dets:
        return 0.0
    tp = fp = 0
    points = []
    for _, hit in sorted(dets, key=lambda d: -d[0]):
        tp, fp = tp + hit, fp + (not hit)
        points.append((tp / n_gt, tp / (tp + fp)))
    ap, prev_r = 0.0, 0.0
    for i, (r, _) in enumerate(points):
        p_interp = max(p for _, p in points[i:])
        ap += (r - prev_r) * p_interp
        prev_r = r
    return round(ap, 6)


def _nms(dets: list[tuple[int, float, Box4]], threshold: float = 0.5) -> list[tuple[int, float, Box4]]:
    kept: list[tuple[int, float, Box4]] = []
    for d in sorted(dets, key=lambda d: -d[1]):
        if all(k[0] != d[0] or iou(k[2], d[2]) < threshold for k in kept):
            kept.append(d)
    return kept


def detect(session, image: Image.Image, score_threshold: float = 0.05) -> list[tuple[int, float, Box4]]:
    rgb = image.convert("RGB")
    w, h = rgb.size
    name = session.get_inputs()[0].name
    found: list[tuple[int, float, Box4]] = []
    for ty in tile_origins(h):
        for tx in tile_origins(w):
            tile = Image.new("RGB", (TILE, TILE), PAD)
            tile.paste(rgb.crop((tx, ty, min(tx + TILE, w), min(ty + TILE, h))), (0, 0))
            x = np.asarray(tile, dtype=np.float32)[:, :, ::-1].transpose(2, 0, 1)[None].copy()  # BGR, CHW
            rows = session.run(None, {name: x})[0][0]
            for cx, cy, bw, bh, obj, *scores in rows:
                cls = int(np.argmax(scores))
                score = float(obj * scores[cls])
                if score >= score_threshold:
                    found.append((cls, score, (cx - bw / 2 + tx, cy - bh / 2 + ty, cx + bw / 2 + tx, cy + bh / 2 + ty)))
    return _nms(found)


def main(argv: list[str] | None = None) -> int:
    import onnxruntime as ort
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--data", default=str(Path(__file__).parent / "data"))
    parser.add_argument("--gate", action="store_true")
    args = parser.parse_args(argv)
    folders = sorted(p for p in Path(args.data).iterdir() if (p / "labels.json").exists()) if Path(args.data).exists() else []
    if not folders:
        print("No evaluation data: export labelled sections from the studio and run ml.eval.convert first.")
        return 2
    session = ort.InferenceSession(args.model)
    per_class = {c: ([], 0) for c in range(len(CLASSES))}
    for folder in folders:
        coco = json.loads((folder / "labels.json").read_text())
        dets = detect(session, Image.open(folder / "image.jpg"))
        line = []
        for c in range(len(CLASSES)):
            gt = [(a["bbox"][0], a["bbox"][1], a["bbox"][0] + a["bbox"][2], a["bbox"][1] + a["bbox"][3])
                  for a in coco["annotations"] if a["category_id"] == c + 1]
            matched = match(gt, [(s, b) for k, s, b in dets if k == c])
            hits = [m for m in matched if m[0] >= 0.4]
            line.append(f"{CLASSES[c]} {sum(h for _, h in hits)}/{len(gt)} (+{sum(not h for _, h in hits)})")
            per_class[c] = (per_class[c][0] + matched, per_class[c][1] + len(gt))
        print(f"{folder.name}: " + ", ".join(line))
    aps = {CLASSES[c]: average_precision(d, n) for c, (d, n) in per_class.items()}
    for name, ap in aps.items():
        print(f"AP@0.5 {name:9s} {ap:.3f}")
    print(f"mAP@0.5 {sum(aps.values()) / len(aps):.3f}")
    if args.gate:
        ok = all(aps[k] >= v for k, v in GATE.items())
        print("GATE PASSED" if ok else "GATE FAILED: improve the generator before shipping this model")
        return 0 if ok else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
