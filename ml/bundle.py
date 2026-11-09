"""python -m ml.bundle   ->   ml/dist/thirdeye-ml.zip, the private Kaggle dataset.

Only what the notebook needs: the Python code, the notebook and your labelled real sections
(ml/eval/data, private). Never the virtualenv, generated data, tests or caches.
"""
from __future__ import annotations

import zipfile
from pathlib import Path

ML = Path(__file__).resolve().parent
SKIP_DIRS = {".venv", "data", "dist", "tests", "__pycache__", ".pytest_cache"}


def files(root: Path = ML) -> list[Path]:
    keep = []
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if not path.is_file():
            continue
        real_section = rel.parts[:2] == ("eval", "data")
        if not real_section and SKIP_DIRS.intersection(rel.parts[:-1]):
            continue
        if real_section and path.suffix not in {".jpg", ".json"}:
            continue
        if real_section or path.suffix in {".py", ".ipynb", ".md", ".txt"}:
            keep.append(rel)
    return keep


def bundle(out: Path = ML / "dist" / "thirdeye-ml.zip", root: Path = ML) -> tuple[Path, list[Path]]:
    out.parent.mkdir(parents=True, exist_ok=True)
    kept = files(root)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in kept:
            z.write(root / rel, Path("ml") / rel)
    return out, kept


if __name__ == "__main__":
    path, kept = bundle()
    sections = sorted({p.parts[2] for p in kept if p.parts[:2] == ("eval", "data")})
    print(f"{path} ({path.stat().st_size / 1e3:.0f} KB, {len(kept)} files)")
    print("Real sections included:", ", ".join(sections) if sections else "none (the notebook will give a provisional score only)")
