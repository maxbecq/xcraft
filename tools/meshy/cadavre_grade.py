"""The Cadavre réanimé's texture (point 408, board A) as its board reads at the game's size, from Meshy's atlas:
- its rags a light cream: Meshy's read near white, and a darker, warmer beige is what the human teamSkin takes for
  leather (r - b over 0.04 below luminance 0.5) and darkens by half, so the shadows stay neutral and only the lit cloth
  is warmed;
- its face (the head's front triangles, found by uvdump.json, in the atlas's face box) a lighter grey-green, neutral
  enough to escape the same leather rule, which had made it a black blot under the hood;
- its eyes yellow, and an emissive map with them alone, so they glow under the hood.
Usage: python3 tools/meshy/cadavre_grade.py SRC.glb UV.json BASE.png EMIT.png, then
Blender -b --factory-startup -P tools/meshy/cadavre_maps.py -- SRC.glb BASE.png EMIT.png DST.glb
UV.json: the body's triangles in rest pose ({c: centre, n: normal, uv}), dumped from SRC.glb. Needs numpy and Pillow.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lighten import read_glb_image, team_zone  # noqa: E402

FACE_BOXES = ((0.03, 0.0, 0.20, 0.20), (0.85, 0.50, 1.0, 0.70))  # u0, v0, u1, v1 of the face's two halves on this atlas (from the top)
EYES = ((0.086, 0.0957), (0.911, 0.5727))  # their pupils, same frame
EYE_R = 0.005  # of the atlas: some 2.5 px once compress.sh brings it to 512
SKIN = np.array([0.56, 0.58, 0.46])  # the board's grey-green
EYE = np.array([1.0, 0.86, 0.35])  # the board's glowing yellow

src, uvjson, base_out, emit_out = sys.argv[1:5]
img, _ = read_glb_image(src)
rgb = np.asarray(img.convert("RGB"), dtype=np.float32) / 255
H, W = rgb.shape[:2]
lum = rgb @ np.array([0.3, 0.59, 0.11])
hi, lo = rgb.max(axis=2), rgb.min(axis=2)
team = team_zone(rgb)[0]

# the face: the head's front triangles, in the face box
mask = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(mask)
for t in json.load(open(uvjson)):
    x, y, z = t["c"]
    if z > 1.40 and abs(x) < 0.13 and y < 0.02 and t["n"][1] < -0.2:
        d.polygon([(u * W, (1 - v) * H) for u, v in t["uv"]], fill=255)
# the triangles leave gaps (the cheeks, the jaw): grown over them, then held to the skin's own colours
face = np.asarray(mask.filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.GaussianBlur(6)), dtype=np.float32) / 255
skinlike = np.clip((0.74 - lum) / 0.06, 0, 1)  # all but the pale hood's rags round it
box = np.zeros((H, W), np.float32)
for u0, v0, u1, v1 in FACE_BOXES:
    box[int(v0 * H):int(v1 * H), int(u0 * W):int(u1 * W)] = 1
face *= box * (1 - team) * skinlike

# the cloth: pale and unsaturated, out of the face and the team colour
cloth = np.clip((hi - 0.42) / 0.15, 0, 1) * np.clip((0.16 - (hi - lo)) / 0.08, 0, 1) * (1 - team) * (1 - face)
lifted = 1 - (1 - rgb) * 0.8
warm = np.clip((lum - 0.5) / 0.1, 0, 1)[..., None]  # warmed only where teamSkin's leather rule cannot reach
cream = lifted * (1 - warm) + lifted * np.array([1.0, 0.965, 0.87]) * warm
out = rgb * (1 - cloth[..., None]) + cream * cloth[..., None]

# the face: its own shading kept, round the grey-green
shade = np.clip(lum / max(float((lum * face).sum() / max(face.sum(), 1)), 1e-3), 0.55, 1.4)[..., None]
out = out * (1 - face[..., None]) + np.clip(SKIN * shade * 0.95, 0, 1) * face[..., None]

# the eyes
yy, xx = np.mgrid[0:H, 0:W]
emit = np.zeros((H, W, 3), np.float32)
for eu, ev in EYES:
    r = np.hypot(xx - eu * W, yy - ev * H) / (EYE_R * W)
    disc = np.clip((1.0 - r) / 0.35, 0, 1)[..., None]
    out = out * (1 - disc) + EYE * disc
    emit = np.maximum(emit, EYE * disc)

Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(base_out)
Image.fromarray((emit * 255).astype(np.uint8)).save(emit_out)
print(f"cloth {cloth.mean():.0%}, face {face.mean():.1%} of the atlas")
