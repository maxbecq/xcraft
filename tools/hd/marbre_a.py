"""Fable's veined marble A (the Isdaris buildings' and units' tiling marble, public/models/marbre-isdaris.jpg) at any
size, for the HD pack: the same procedural recipe as recherches-visuelles/isdaris-batiments/3d/blender-fable/
marbres-test/marbres-texture.py (seed 21), without Blender. The veins and clouds depend only on the noise grid, not on
the pixel count, so a 2048 px marble is the 512 px one, sharper; only the pixel grain is drawn at the new size, from
its own generator, so the veins' random draws stay those of the 512 px original.

Usage: blender -b --factory-startup -P tools/hd/marbre_a.py -- 2048 out.png
"""
import sys
import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
N = int(args[0])
rng = np.random.default_rng(21)


def octave(p):
    g = rng.random((p, p)); x = np.arange(N) * p / N; i0 = np.floor(x).astype(int); t = x - i0; t = t * t * (3 - 2 * t); i1 = (i0 + 1) % p
    a = g[i0][:, i0] * (1 - t)[None, :] + g[i0][:, i1] * t[None, :]; b = g[i1][:, i0] * (1 - t)[None, :] + g[i1][:, i1] * t[None, :]
    return a * (1 - t)[:, None] + b * t[:, None]


def F(p0, n=4):
    return sum(octave(p0 * 2 ** k) / 2 ** k for k in range(n)) / sum(1 / 2 ** k for k in range(n))


def veine(f, largeur, dur=1.5):
    return np.clip(1 - np.abs(f - 0.5) / largeur, 0, 1) ** dur


Y, X = np.mgrid[0:N, 0:N]


def filon(kx, ky, onde, largeur, dur=1.4, decal=0.0, n=1):
    ph = n * ((kx * X + ky * Y) / N + onde * (F(2) - 0.5) + onde * 0.25 * (F(8, 3) - 0.5)) + decal
    return np.clip(1 - np.abs(np.sin(np.pi * ph)) / largeur, 0, 1) ** dur


val = 0.875 + 0.09 * (F(3, 3) - 0.5) + 0.05 * (F(24, 3) - 0.5)
rng.random((512, 512))  # the original's grain draw, so the veins below take the same random numbers
val = val + 0.02 * (np.random.default_rng(2121).random((N, N)) - 0.5)
rgb = np.stack([val] * 3, -1)
for m, f in [(filon(1, 2, 0.9, 0.05), 0.30), (filon(2, -1, 0.7, 0.04, 1.6, 0.3), 0.16), (veine(F(4), 0.012), 0.08), (veine(F(3), 0.06, 1.0), 0.06)]:
    rgb -= m[..., None] * f * np.array((1.0, 0.95, 0.85))
# Saved as the original was (Blender takes the rows bottom first), lossless here: the pack encodes it after.
img = bpy.data.images.new("marbre", N, N, alpha=False)
img.pixels = np.concatenate([np.clip(rgb, 0, 1), np.ones((N, N, 1))], -1).astype(np.float32).ravel()
img.filepath_raw = args[1]
img.file_format = "PNG"
img.save()
