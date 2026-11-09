import json
from pathlib import Path

ML = Path(__file__).resolve().parents[1]


def test_notebook_is_valid_and_runs_the_pipeline():
    nb = json.loads((ML / "train.ipynb").read_text())
    assert nb["nbformat"] == 4
    code = "\n".join("".join(c["source"]) for c in nb["cells"] if c["cell_type"] == "code")
    for needed in ("ml.synth.generate", "tools/train.py", "ml.export_onnx", "ml.eval.score", "--gate", "--synthetic", "git checkout", "latest_ckpt.pth"):
        assert needed in code
    assert "tools/export_onnx.py" not in code  # calls torch.onnx._export, gone from current torch


def test_experiment_declares_six_classes():
    source = (ML / "yolox_exp.py").read_text()
    assert "self.num_classes = 6" in source and "depthwise=True" in source


def test_training_skips_yolox_evaluation():
    # YOLOX's COCO evaluation ran out of RAM on Kaggle; the exported model is scored by ml.eval.score instead.
    source = (ML / "yolox_exp.py").read_text()
    assert "self.max_epoch, self.no_aug_epochs = 25, 3" in source
    exp = _load_exp()
    exp.eval_interval = 1  # what YOLOX's trainer does when the no-augmentation epochs start
    assert exp.eval_interval == 10_000


def _load_exp():
    """Loads yolox_exp.py with stand-ins for torch and yolox, which the local venv does not install."""
    import importlib.util
    import sys
    import types

    class BaseExp:
        def __init__(self):
            self.eval_interval = 10

    fakes = {"torch": types.ModuleType("torch"), "torch.nn": types.ModuleType("torch.nn"),
             "yolox": types.ModuleType("yolox"), "yolox.exp": types.ModuleType("yolox.exp")}
    fakes["torch"].nn = fakes["torch.nn"]
    fakes["yolox.exp"].Exp = BaseExp
    saved = {name: sys.modules.get(name) for name in fakes}
    sys.modules.update(fakes)
    try:
        spec = importlib.util.spec_from_file_location("plan_exp", ML / "yolox_exp.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.Exp()
    finally:
        for name, old in saved.items():
            if old is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = old
