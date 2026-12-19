"""Paints the Pod's porthole glass and screen after concept 2 (the user 19/12: « une texture intéressante pour
l'intérieur du hublot, à l'image de la 2D », « mieux détailler cette fenêtre »): an amber glass lit from within, bright
at its heart, a faint hexagonal mesh, a gloss; a deep blue screen with two bright upright bars, scan lines, a darker
bevel. Usage: Blender -b --factory-startup -P tools/blender/z_pod_paint.py -- <out dir>  (writes hublot.png, ecran.png)
"""
import math
import os
import sys

import numpy as np
import bpy

out = sys.argv[sys.argv.index("--") + 1]
os.makedirs(out, exist_ok=True)
N = 512
y, x = np.mgrid[0:N, 0:N] / (N - 1) * 2 - 1


def save(c, name):
    """Softened (a 3x3 box, twice), flipped to Blender's bottom-up rows, saved as png."""
    for _ in range(2):
        c = sum(np.roll(np.roll(c, a, 0), b, 1) for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9.0
    h, w = c.shape[:2]
    img = bpy.data.images.new(name, w, h)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(c[::-1], 0, 1)  # a byte image: its pixels are sRGB already
    img.pixels[:] = px.ravel()
    img.filepath_raw, img.file_format = os.path.join(out, name), "PNG"
    img.save()


def lerp(a, b, t):
    return a[None, None, :] * (1 - t[..., None]) + b[None, None, :] * t[..., None]


# the porthole: radial amber, a hexagonal mesh, a gloss top left, a dark rim
r = np.hypot(x, y)
c = lerp(np.array((1.0, 0.95, 0.62)), np.array((1.0, 0.55, 0.06)), np.clip(r / 0.75, 0, 1))
edge = np.clip((r - 0.72) / 0.28, 0, 1)
c = c * (1 - edge[..., None]) + np.array((0.55, 0.16, 0.02)) * edge[..., None]
s = 9.0  # hex cells across
q = x * s / math.sqrt(3) - y * s / 3
rr = y * s * 2 / 3
fx, fz = np.round(q), np.round(rr)
fy = np.round(-q - rr)
dx, dz, dy = np.abs(fx - q), np.abs(fz - rr), np.abs(fy - (-q - rr))
line = np.clip((np.maximum(np.maximum(dx, dy), dz) - 0.42) / 0.06, 0, 1)  # 1 on the cells' edges
c = c * (1 - 0.12 * line[..., None])
gl = np.clip(1 - np.hypot(x + 0.35, y + 0.4) / 0.35, 0, 1) ** 2
c = c + gl[..., None] * 0.35
c[r > 0.98] = (0.25, 0.08, 0.02)
save(c, "hublot.png")

# the screen: deep blue to bright at its heart, two upright light bars, scan lines, a darker bevel
W, H = 512, 420
y, x = np.mgrid[0:H, 0:W]
u, v = x / (W - 1) * 2 - 1, y / (H - 1) * 2 - 1
d = np.maximum(np.abs(u), np.abs(v))
c = lerp(np.array((0.35, 0.75, 1.0)), np.array((0.0, 0.18, 0.75)), np.clip(d / 0.95, 0, 1))
for bx in (-0.18, 0.18):  # the bars
    b = np.clip(1 - np.abs(u - bx) / 0.1, 0, 1) * np.clip(1 - np.abs(v) / 0.7, 0, 1)
    c = c + b[..., None] * np.array((0.6, 0.5, 0.3))
c = c * (1 - 0.06 * ((y // 6) % 2))[..., None]
bev = np.clip((d - 0.86) / 0.14, 0, 1)
c = c * (1 - 0.6 * bev[..., None])
save(c, "ecran.png")
print("ok")
