"""The Drone de combat's painted chin (user 22/12 on V26: « Peut être utiliser plutôt une texture pour reproduire la bouche
d'aération et l'effet mandibule du menton? »): the 2D front view's vent and stepped jaw plates traced shape by shape
(ref/face.png, x 640 to 802, y 440 to 530, drawn 8 times larger), each with its height, so colour and relief agree.
Usage: python3 tools/blender/z_drone_menton.py <painted grey tile> <out dir>   -> menton-couleur.png, menton-relief.png
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

W, H, K = 1296, 720, 2                                    # the crop, and the oversampling the shapes are drawn at
rng = np.random.default_rng(4)
tile = np.asarray(Image.open(sys.argv[1]).convert("RGB").resize((1400, 1400)), float)[:H, :W] / 255
tile = tile / tile.mean((0, 1)) * 0.92 + 0.08


def noise(s):
    n = gaussian_filter(rng.standard_normal((H, W)), s)
    return n / n.std()


height = np.zeros((H, W))
tone = np.full((H, W), 0.10)                               # the hollow behind everything
rust = np.zeros((H, W))


def plate(pts, h, t, bevel=9, r=0.0, slope=0.0, both=True):
    """A plate over what is there: its height h (0 to 1) reached over a bevel, its tone t, its rust r; slope tilts it
    down to its foot; both: its twin on the other side too."""
    for flip in (False, True) if both else (False,):
        im = Image.new("L", (W * K, H * K))
        d = ImageDraw.Draw(im)
        d.polygon([((W - x if flip else x) * K, y * K) for x, y in pts], fill=255)
        paint(np.asarray(im.resize((W, H), Image.LANCZOS)) > 127, h, t, bevel, r, slope)


def paint(m, h, t, bevel, r, slope=0.0):
    ring = distance_transform_edt(~m) < 6                   # the black joint round it
    height[ring & ~m] = np.minimum(height, 0.05)[ring & ~m]
    tone[ring & ~m] = 0.05
    d = distance_transform_edt(m)
    ys = np.where(m.any(1))[0]
    fall = (np.arange(H)[:, None] - ys[0]) / max(1, np.ptp(ys)) * slope
    height[m] = (h * (0.35 + 0.65 * np.minimum(d / bevel, 1)) - fall)[m]
    tone[m] = t
    rust[m] = r


def disc(x, y, rx, ry, h, t):
    yy, xx = np.mgrid[0:H, 0:W]
    for cx in (x, W - x):
        paint(((xx - cx) / rx) ** 2 + ((yy - y) / ry) ** 2 < 1, h, t, 16, 0.1)
        paint(((xx - cx) / rx) ** 2 + ((yy - y) / ry) ** 2 < 0.2, h * 1.12, t * 0.8, 6, 0.0)


# from the outside in, then the vent
plate([(-10, -10), (100, -10), (150, 300), (150, 420), (70, 480), (-10, 430)], 0.8, 0.8, 14, 0.3)
plate([(160, 520), (300, 610), (390, 720), (0, 720), (0, 460)], 0.25, 0.4, 10, 0.2)
plate([(135, 62), (235, 130), (252, 330), (300, 440), (300, 596), (168, 512), (150, 300)], 0.72, 0.9, 12, 0.35)
plate([(254, 412), (298, 450), (298, 592), (252, 562)], 0.86, 1.15, 9, 0.5)
plate([(185, -10), (330, 65), (388, 185), (350, 214), (268, 158), (200, 60)], 0.8, 0.72, 16, 0.1)
plate([(268, 176), (344, 236), (352, 396), (330, 440), (312, 400), (280, 330)], 0.66, 0.95, 10, 0.15)
plate([(364, 236), (386, 236), (392, 430), (368, 420)], 0.42, 0.6, 8)
plate([(398, 236), (418, 236), (420, 430), (400, 430)], 0.42, 0.6, 8)
plate([(400, 190), (896, 190), (862, 246), (434, 246)], 0.6, 0.62, 12, 0.1, both=False)                    # under the nose
plate([(424, 256), (872, 256), (866, 566), (430, 566)], 0.03, 0.07, 6, both=False)                          # the vent
for y0, y1, t in ((268, 294, 0.55), (312, 354, 0.95), (374, 416, 0.95), (438, 480, 0.8), (500, 558, 1.0)):  # its slats
    plate([(482, y0), (814, y0), (806, y1), (490, y1)], 0.5, t, 9, 0.15, slope=0.32, both=False)
plate([(428, 262), (468, 268), (492, 322), (492, 380), (452, 434), (428, 428)], 0.74, 0.9, 11, 0.1)
plate([(312, 494), (432, 566), (402, 652), (306, 598)], 0.72, 0.85, 11, 0.5)
plate([(436, 574), (860, 574), (884, 652), (412, 652)], 0.8, 0.95, 13, 0.35, both=False)                    # the lip
plate([(626, 566), (670, 566), (648, 590)], 0.1, 0.12, 4, both=False)
disc(415, 490, 54, 64, 0.95, 0.9)

height = gaussian_filter(height, 1.2)
# painted light: hollows dark, edges turned up light and worn, those turned down shaded
gy, gx = np.gradient(gaussian_filter(height, 1.5))
hollow = np.clip((gaussian_filter(height, 22) - height) * 1.1, 0, 0.6)
col = tone[..., None] * tile * (1 - hollow[..., None])
up, down = np.clip(gy * 18, 0, 1), np.clip(-gy * 14, 0, 1)
wear = up * np.clip(0.75 + 0.35 * noise(9), 0.2, 1)
col = col * (1 - 0.45 * down[..., None]) + wear[..., None] * np.array([0.8, 0.74, 0.67])
stain = np.clip((noise(22) + 0.45 * noise(6)) * 0.8 - 0.75 + rust * 1.4, 0, 1) * np.clip(rust * 3, 0, 1) * (tone > 0.3)
col = col * (1 - 0.6 * stain[..., None]) + stain[..., None] * np.array([0.72, 0.34, 0.18]) * 0.75
col = np.clip(col * np.array([0.385, 0.36, 0.335]) + 0.02, 0, 1)                            # the painted steel's own value, as an sRGB image
out = sys.argv[2]
Image.fromarray((col * 255).astype(np.uint8)).save(os.path.join(out, "menton-couleur.png"))
Image.fromarray((np.clip(height, 0, 1) * 255).astype(np.uint8)).save(os.path.join(out, "menton-relief.png"))
