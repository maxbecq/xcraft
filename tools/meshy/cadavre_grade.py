"""The Cadavre réanimé's texture (point 408, board A) as its board reads at the game's size, from Meshy's atlas:
- its face (the head's front triangles, found by uvdump.json, in the atlas's face boxes) and its arms and hands a dull
  grey-brown dead skin, their own shading kept; the body is drawn out of the shiny soldiers' grading (models.ts DULL), so
  these dark, near neutral tones are neither glossed as steel nor darkened as leather;
- its eyes yellow, and an emissive map with them alone, so they glow under the hood;
- pale cloth lifted to a cream (Meshy's v2 rags already are: the step barely touches them).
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
SKIN_FACE = np.array([0.58, 0.53, 0.44])  # the board's dark grey-brown
SKIN_ARM = np.array([0.52, 0.47, 0.39])  # its arms and hands, an earthy grey
EYE = np.array([1.0, 0.86, 0.35])  # the board's glowing yellow

src, uvjson, base_out, emit_out = sys.argv[1:5]
img, _ = read_glb_image(src)
rgb = np.asarray(img.convert("RGB"), dtype=np.float32) / 255
H, W = rgb.shape[:2]
lum = rgb @ np.array([0.3, 0.59, 0.11])
hi, lo = rgb.max(axis=2), rgb.min(axis=2)
team = team_zone(rgb)[0]

def region(keep, grow):
    """The atlas under the body's triangles that keep() picks, grown over the gaps between them by grow px."""
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    for t in tris:
        if keep(*t["c"], t["n"]):
            d.polygon([(u * W, (1 - v) * H) for u, v in t["uv"]], fill=255)
    return np.asarray(mask.filter(ImageFilter.MaxFilter(grow)).filter(ImageFilter.GaussianBlur(2)), dtype=np.float32) / 255


tris = json.load(open(uvjson))
skinlike = np.clip((0.62 - lum) / 0.06, 0, 1) * (1 - team)  # out of the pale rags and the team patches
box = np.zeros((H, W), np.float32)
for u0, v0, u1, v1 in FACE_BOXES:
    box[int(v0 * H):int(v1 * H), int(u0 * W):int(u1 * W)] = 1
# grown little: more ran onto the hood's inside next to it in the atlas, a pale patch at the neck in profile
face = region(lambda x, y, z, n: z > 1.40 and abs(x) < 0.13 and y < 0.02 and n[1] < -0.2, 9) * box * skinlike
arms = region(lambda x, y, z, n: abs(x) > 0.22 and 0.6 < z < 1.35, 9) * skinlike * (1 - face)

# the cloth: pale and unsaturated, out of the face and the team colour
cloth = np.clip((hi - 0.42) / 0.15, 0, 1) * np.clip((0.16 - (hi - lo)) / 0.08, 0, 1) * (1 - team) * (1 - face) * (1 - arms)
lifted = 1 - (1 - rgb) * 0.8
warm = np.clip((lum - 0.5) / 0.1, 0, 1)[..., None]  # the lit cloth warmed, its shadows kept neutral
cream = lifted * (1 - warm) + lifted * np.array([1.0, 0.965, 0.87]) * warm
out = rgb * (1 - cloth[..., None]) + cream * cloth[..., None]

# the skin: its own shading kept, round the board's colours
for zone, colour in ((face, SKIN_FACE), (arms, SKIN_ARM)):
    shade = np.clip(lum / max(float((lum * zone).sum() / max(zone.sum(), 1)), 1e-3), 0.55, 1.4)[..., None]
    out = out * (1 - zone[..., None]) + np.clip(colour * shade, 0, 1) * zone[..., None]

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
print(f"cloth {cloth.mean():.0%}, face {face.mean():.1%}, arms {arms.mean():.1%} of the atlas")
