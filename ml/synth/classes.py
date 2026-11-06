"""Class order shared with the studio (src/lib/layouts/plan-tiles.ts). Never reorder: it is baked into trained models."""
CLASSES = ("shelf", "checkout", "cold", "wall", "column", "entrance")
CLASS_ID = {name: i for i, name in enumerate(CLASSES)}
