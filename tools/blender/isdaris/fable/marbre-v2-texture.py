# blender -b -P marbre-v2-texture.py  →  textures/marbre-v2.jpg : marbre blanc, 512 px, qui se répète sans raccord. Essai, pour l'Émetteur seulement.
# Par rapport à marbre.jpg : veines presque effacées, larges et floues ; grain fin ; petites variations de ton. Aspect de pierre polie un peu mate.
import bpy, os
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); N = 512; rng = np.random.default_rng(11)


def octave(p):
    g = rng.random((p, p)); x = np.arange(N) * p / N; i0 = np.floor(x).astype(int); t = x - i0; t = t * t * (3 - 2 * t); i1 = (i0 + 1) % p
    a = g[i0][:, i0] * (1 - t)[None, :] + g[i0][:, i1] * t[None, :]; b = g[i1][:, i0] * (1 - t)[None, :] + g[i1][:, i1] * t[None, :]
    return a * (1 - t)[:, None] + b * t[:, None]


def fractal(p0, n=4):
    return sum(octave(p0 * 2 ** k) / 2 ** k for k in range(n)) / sum(1 / 2 ** k for k in range(n))


veine = np.clip(1 - np.abs(fractal(2) - 0.5) / 0.035, 0, 1) ** 2  # large et floue
ton = fractal(3, 3) - 0.5; moucheture = fractal(24, 3) - 0.5; grain = rng.random((N, N)) - 0.5
val = 0.875 + 0.07 * ton + 0.05 * moucheture + 0.022 * grain
rgb = np.stack([val - veine * k for k in (0.05, 0.046, 0.036)], -1)
img = bpy.data.images.new("marbre-v2", N, N, alpha=False)
img.pixels = np.concatenate([np.clip(rgb, 0, 1), np.ones((N, N, 1))], -1).astype(np.float32).ravel()
img.filepath_raw = os.path.join(here, "textures", "marbre-v2.jpg"); img.file_format = "JPEG"; bpy.context.scene.render.image_settings.quality = 86; img.save()
