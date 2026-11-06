# ThirdEye plan detector

Free, on-device detection of shelves, checkouts, cold cabinets, walls, columns and entrances in store plans.

## 1. Label real plans (evaluation only)
1. In the studio, place the plan and draw the elements of one representative section with the usual objects.
2. Zoom so the labelled section fills the view, then use the menu item "Exporter pour l'entraînement".
3. `ml/.venv/bin/python -m ml.eval.convert ~/Downloads/entrainement-<id>.json --name <plan-name>`

These real plans are never used for training. `ml/eval/data/` is not committed.

## 2. Train on Kaggle (free GPU)
1. Create a **private** Kaggle dataset named `thirdeye-ml` and upload the `ml/` folder (it includes your real sections).
2. Create a notebook from `ml/train.ipynb`, attach the dataset, choose GPU, Run all (about 2 to 4 hours).
3. If the last cell prints `GATE PASSED`, download `plan-detector.onnx`.

## 3. Install the model in the studio
Copy it to `public/vendor/plan-detector-v1/plan-detector.onnx`. A new model gets a new folder (`-v2`) so a cached old model is never reused.

## Local checks
`python3.12 -m venv ml/.venv && ml/.venv/bin/pip install -r ml/requirements.txt && ml/.venv/bin/python -m pytest ml/tests -q`
