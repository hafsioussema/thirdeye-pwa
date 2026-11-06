import json
from pathlib import Path

ML = Path(__file__).resolve().parents[1]


def test_notebook_is_valid_and_runs_the_pipeline():
    nb = json.loads((ML / "train.ipynb").read_text())
    assert nb["nbformat"] == 4
    code = "\n".join("".join(c["source"]) for c in nb["cells"] if c["cell_type"] == "code")
    for needed in ("ml.synth.generate", "tools/train.py", "tools/export_onnx.py", "--decode_in_inference", "--opset 17", "ml.eval.score", "--gate"):
        assert needed in code


def test_experiment_declares_six_classes():
    source = (ML / "yolox_exp.py").read_text()
    assert "self.num_classes = 6" in source and "depthwise=True" in source
