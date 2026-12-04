"""Gaïa's robe band from the user's ChatGPT ivy-on-linen texture (03/12, texture-lierre-lin.png, dense low, sparse high):
the same band gaia-xd.py takes from gaia-vines.py. Twice across (the texture once round her would stretch the leaves
2x wide), its seams at her sides rather than her front and back; the linen keyed out to alpha, so the model's own cloth
stays round it and where the bell's edges fade.
Usage: uv run --no-project --with numpy --with pillow python gaia-band.py texture.png out.png"""
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1:3]
a = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w, _ = a.shape
linen = np.median(a[: h // 5].reshape(-1, 3), 0)  # the top is mostly bare linen
# The seam: left and right edges already nearly match (measured 03/12: 13 against 10 between neighbouring columns).
band = np.concatenate([a, a], 1)
band = np.roll(band, w // 2, 1)  # seams at u 0.25 and 0.75: her sides
d = np.linalg.norm(band - linen, axis=-1)
alpha = np.clip((d - 34) / 30, 0, 1)  # the weave's darker threads stay linen
out = np.dstack([band, alpha * 255]).round().clip(0, 255).astype(np.uint8)
Image.fromarray(out, "RGBA").save(dst)
print("linen", linen.round(), "ivy share", float((alpha > 0.5).mean()).__round__(3))
