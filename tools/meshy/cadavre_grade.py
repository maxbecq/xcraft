"""The Cadavre réanimé's texture (point 408, board A), from Meshy 6's atlas: its skin and rags already read as the
board (a dull grey-brown dead skin, cream rags; the body is drawn out of the shiny soldiers' grading, models.ts DULL),
so only its eyes are painted: yellow, and in an emissive map of their own, so they glow under the hood.
Usage: python3 tools/meshy/cadavre_grade.py SRC.glb BASE.png EMIT.png, then
Blender -b --factory-startup -P tools/meshy/cadavre_maps.py -- SRC.glb BASE.png EMIT.png DST.glb
Needs numpy and Pillow.
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lighten import read_glb_image  # noqa: E402

EYES = ((0.9048, 0.0781), (0.9023, 0.8198))  # their pupils on this atlas (u, v from the top), one per half of the face
EYE_R = 0.0045  # of the atlas: some 1 px once compress.sh brings it to 512, its glow does the rest
EYE = np.array([1.0, 0.86, 0.35])  # the board's glowing yellow

src, base_out, emit_out = sys.argv[1:4]
img, _ = read_glb_image(src)
out = np.asarray(img.convert("RGB"), dtype=np.float32) / 255
H, W = out.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]
emit = np.zeros((H, W, 3), np.float32)
for eu, ev in EYES:
    r = np.hypot(xx - eu * W, yy - ev * H) / (EYE_R * W)
    disc = np.clip((1.0 - r) / 0.35, 0, 1)[..., None]
    out = out * (1 - disc) + EYE * disc
    emit = np.maximum(emit, EYE * disc)

Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(base_out)
Image.fromarray((emit * 255).astype(np.uint8)).save(emit_out)
print(f"eyes at {EYES}")
