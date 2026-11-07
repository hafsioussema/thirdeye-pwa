import zipfile

from ml.bundle import bundle


def test_bundle_has_the_pipeline_and_real_sections_only(tmp_path):
    root = tmp_path / "ml"
    for rel in ("synth/generate.py", "eval/score.py", "train.ipynb", "export_onnx.py", "eval/data/hyper/image.jpg",
                "eval/data/hyper/labels.json", ".venv/lib/x.py", "data/synth/a.jpg", "tests/test_x.py", "synth/__pycache__/a.pyc", "x.onnx"):
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text("x")
    out, _ = bundle(tmp_path / "out.zip", root)
    names = set(zipfile.ZipFile(out).namelist())
    assert names == {"ml/synth/generate.py", "ml/eval/score.py", "ml/train.ipynb", "ml/export_onnx.py",
                     "ml/eval/data/hyper/image.jpg", "ml/eval/data/hyper/labels.json"}
