"""The Cadavre réanimé's rags from white to the dirty linen of its board (point 408, board A): Meshy's texture reads
near white under the game's light. Pale, unsaturated pixels (the cloth) take a grimy beige, by their own shading;
skin, boots, stains and the team colour zone untouched.
Usage: python3 tools/meshy/cadavre_grade.py SRC.glb DST.glb (plain glTF, before compress.sh). Needs numpy and Pillow.
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lighten import read_glb_image, team_zone, write_glb_image  # noqa: E402

LINEN = np.array([0.97, 0.93, 0.84])  # a cream: a warmer, darker one reads as leather to teamSkin, which darkens it

src, dst = sys.argv[1:3]
img, _ = read_glb_image(src)
rgb = np.asarray(img.convert("RGB"), dtype=np.float32) / 255
hi, lo = rgb.max(axis=2), rgb.min(axis=2)
cloth = np.clip((hi - 0.45) / 0.15, 0, 1) * np.clip((0.16 - (hi - lo)) / 0.08, 0, 1) * (1 - team_zone(rgb)[0])
out = rgb * (1 - cloth[..., None]) + rgb * LINEN * cloth[..., None]
write_glb_image(src, dst, Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)))
print(f"cloth {cloth.mean():.0%} of the atlas")
