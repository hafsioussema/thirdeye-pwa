import base64
import io
import json

import onnxruntime as ort
from PIL import Image

from ml.eval.convert import convert
from ml.eval.score import average_precision, detect, match
from ml.make_test_model import build


def data_url(image: Image.Image) -> str:
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def test_convert_crops_the_region_and_maps_types(tmp_path):
    export = {
        "version": 1, "image": data_url(Image.new("RGB", (200, 100), "white")),
        "floor": {"width": 20, "depth": 10}, "region": {"x0": -10, "z0": -5, "x1": 0, "z1": 5},
        "objects": [
            {"type": "shelf", "x": -5, "z": 0, "width": 4, "depth": 1, "rotation": 0},
            {"type": "fridge", "x": -8, "z": -3, "width": 2, "depth": 1, "rotation": 0},
            {"type": "shelf", "x": 5, "z": 0, "width": 4, "depth": 1, "rotation": 0},
            {"type": "display", "x": -2, "z": 2, "width": 1, "depth": 1, "rotation": 0},
        ],
    }
    coco = convert(export, tmp_path)
    assert Image.open(tmp_path / "image.jpg").size == (100, 100)
    names = {c["id"]: c["name"] for c in coco["categories"]}
    got = sorted((names[a["category_id"]], [round(v) for v in a["bbox"]]) for a in coco["annotations"])
    assert got == [("cold", [10, 15, 20, 10]), ("shelf", [30, 45, 40, 10])]
    assert json.loads((tmp_path / "labels.json").read_text()) == coco


def test_average_precision():
    assert average_precision([(0.9, True), (0.8, True)], 2) == 1.0
    assert abs(average_precision([(0.9, True), (0.8, False), (0.7, True)], 2) - 0.8333) < 1e-3
    assert average_precision([], 3) == 0.0


def test_match_uses_iou_and_each_truth_once():
    gt = [(0, 0, 10, 10)]
    assert match(gt, [(0.9, (0, 0, 10, 10)), (0.8, (1, 1, 10, 10))]) == [(0.9, True), (0.8, False)]
    assert match(gt, [(0.9, (20, 20, 30, 30))]) == [(0.9, False)]


def test_detect_runs_the_onnx_model_with_tiling(tmp_path):
    path = tmp_path / "test.onnx"
    build(str(path))
    session = ort.InferenceSession(str(path))
    found = sorted(detect(session, Image.new("RGB", (640, 440), "white"), score_threshold=0.4))
    assert [c for c, _, _ in found] == [0, 1]
    cls, score, box = found[0]
    assert abs(score - 0.855) < 1e-3 and [round(v) for v in box] == [170, 180, 470, 220]
