"""python -m ml.export_onnx --ckpt best_ckpt.pth --out plan-detector.onnx

Exports a trained checkpoint in the format the studio reads: input [1,3,640,640] (BGR, 0-255),
output [1,8400,11] decoded boxes (cx, cy, w, h, objectness, 6 class scores), opset 17.
YOLOX's own tools/export_onnx.py calls torch.onnx._export, which recent torch no longer has.
"""
from __future__ import annotations

import argparse
import inspect
import os
from pathlib import Path

EXPECTED = [1, 8400, 11]


def export(ckpt: str, out: str, exp_file: str = str(Path(__file__).with_name("yolox_exp.py"))) -> list[int]:
    import torch
    from torch import nn
    from yolox.exp import get_exp
    from yolox.models.network_blocks import SiLU
    from yolox.utils import replace_module

    exp = get_exp(exp_file, None)
    model = exp.get_model()
    state = torch.load(ckpt, map_location="cpu", weights_only=False)
    model.load_state_dict(state.get("model", state))
    model.eval()
    model = replace_module(model, nn.SiLU, SiLU)
    model.head.decode_in_inference = True
    dummy = torch.randn(1, 3, *exp.test_size)
    kwargs = {"input_names": ["images"], "output_names": ["output"], "opset_version": 17}
    if "dynamo" in inspect.signature(torch.onnx.export).parameters:
        kwargs["dynamo"] = False  # the classic exporter gives a single self-contained file
    torch.onnx.export(model, dummy, out, **kwargs)
    return check(out)


def check(path: str) -> list[int]:
    import numpy as np
    import onnxruntime as ort
    session = ort.InferenceSession(path)
    x = np.zeros((1, 3, 640, 640), dtype=np.float32)
    shape = list(session.run(None, {session.get_inputs()[0].name: x})[0].shape)
    if shape != EXPECTED:
        raise SystemExit(f"Unexpected output shape {shape}, the studio expects {EXPECTED}")
    return shape


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--ckpt", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    shape = export(args.ckpt, args.out)
    print(f"Exported {args.out} ({os.path.getsize(args.out) / 1e6:.1f} MB), output {shape}")


if __name__ == "__main__":
    main()
