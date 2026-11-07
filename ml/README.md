# ThirdEye plan detector

Free, on-device detection of shelves, checkouts, cold cabinets, walls, columns and entrances in store plans.

## 1. Label real plans (evaluation only, recommended before training)
1. In the studio, place the plan and draw the elements of one representative section with the usual objects.
2. Zoom so the labelled section fills the view, then use the menu item "Exporter pour l'entraînement".
3. `ml/.venv/bin/python -m ml.eval.convert ~/Downloads/entrainement-<id>.json --name <plan-name>`

These real plans are never used for training, only to decide whether a model is good enough. `ml/eval/data/` is not committed.

## 2. Train on Kaggle (free GPU, about 2.5 hours)
1. `ml/.venv/bin/python -m ml.bundle` writes `ml/dist/thirdeye-ml.zip` (code, notebook and your labelled sections only).
2. On kaggle.com: **Datasets > New dataset**, upload the zip, name it `thirdeye-ml`, keep it **Private**.
3. **Code > New notebook > File > Import notebook**, choose `ml/train.ipynb`.
4. In the notebook: **Add Input** > your `thirdeye-ml` dataset; **Settings > Accelerator > GPU T4 x2** (training uses both GPUs) (phone verification is needed once for GPUs).
5. **Save Version > Save & Run All**. It runs in the background; you can close the browser.
6. When the version is done, open it, **Output** tab, download `plan-detector.onnx`.

The score cell prints `GATE PASSED` / `GATE FAILED` when the zip had real sections, or `PROVISIONAL` when it did not.

## 3. Check and install the model
- After a `PROVISIONAL` run, label real sections (step 1) and score locally:
  `ml/.venv/bin/python -m ml.eval.score --model ~/Downloads/plan-detector.onnx --gate`
- Only after `GATE PASSED`: copy it to `public/vendor/plan-detector-v1/plan-detector.onnx`. A new model gets a new
  folder (`-v2`) so a cached old model is never reused.
- Exception: v4 (in `plan-detector-v1`) was shipped at the owner's request although it failed the gate
  (checkouts 0.01, cold 0.16 on four real plans). Every detection still has to be confirmed before publishing.

## Local checks
`python3.12 -m venv ml/.venv && ml/.venv/bin/pip install -r ml/requirements.txt && ml/.venv/bin/python -m pytest ml/tests -q`

`ml/export_onnx.py` replaces YOLOX's `tools/export_onnx.py`, which calls `torch.onnx._export` (removed from current torch).
It was checked with torch 2.15 and onnxruntime-web 1.31.1: output `[1, 8400, 11]`, about 3.7 MB.
