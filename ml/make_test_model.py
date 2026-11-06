"""python -m ml.make_test_model public/vendor/plan-detector-test/plan-detector.onnx

Same input and output shapes as the trained YOLOX export, but fixed detections (not trained).
"""
from __future__ import annotations

import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def build(path: str) -> None:
    out = np.zeros((1, 8400, 11), dtype=np.float32)
    out[0, 0, :] = [320, 200, 300, 40, 0.9, 0.95, 0, 0, 0, 0, 0]  # shelf
    out[0, 1, :] = [200, 400, 40, 70, 0.9, 0, 0.95, 0, 0, 0, 0]   # checkout
    node = helper.make_node("Constant", [], ["output"], value=numpy_helper.from_array(out, "fixed"))
    graph = helper.make_graph(
        [node], "plan_detector_test",
        [helper.make_tensor_value_info("images", TensorProto.FLOAT, [1, 3, 640, 640])],
        [helper.make_tensor_value_info("output", TensorProto.FLOAT, [1, 8400, 11])],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    onnx.save(model, path)


if __name__ == "__main__":
    build(sys.argv[1])
