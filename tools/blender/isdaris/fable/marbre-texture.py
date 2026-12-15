# blender -b -P marbre-texture.py  →  textures/marbre.jpg : marbre blanc veiné discret, 512 px, qui se répète sans raccord.
# Une seule texture pour tous les bâtiments (kit.marble_img), posée par projection simple (kit.box_uv). Bruit périodique : les veines
# suivent une ligne de niveau du bruit, donc elles se raccordent d'un bord à l'autre.
import bpy, os
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); N = 512; rng = np.random.default_rng(7)


def octave(p):
    g = rng.random((p, p)); x = np.arange(N) * p / N; i0 = np.floor(x).astype(int); t = x - i0; t = t * t * (3 - 2 * t); i1 = (i0 + 1) % p
    a = g[i0][:, i0] * (1 - t)[None, :] + g[i0][:, i1] * t[None, :]; b = g[i1][:, i0] * (1 - t)[None, :] + g[i1][:, i1] * t[None, :]
    return a * (1 - t)[:, None] + b * t[:, None]


def fractal(p0, n=4):
    return sum(octave(p0 * 2 ** k) / 2 ** k for k in range(n)) / sum(1 / 2 ** k for k in range(n))


vein = lambda f, w: np.clip(1 - np.abs(f - 0.5) / w, 0, 1) ** 2  # 1 sur la ligne de niveau 0,5
v = np.clip(0.9 * vein(fractal(2), 0.012) + 0.45 * vein(fractal(3), 0.008), 0, 1); cloud = fractal(2, 3) - 0.5
rgb = np.stack([0.905 + 0.035 * cloud - v * k for k in (0.17, 0.155, 0.125)], -1)  # veines gris bleuté
img = bpy.data.images.new("marbre", N, N, alpha=False)
img.pixels = np.concatenate([np.clip(rgb, 0, 1), np.ones((N, N, 1))], -1).astype(np.float32).ravel()
img.filepath_raw = os.path.join(here, "textures", "marbre.jpg"); img.file_format = "JPEG"; bpy.context.scene.render.image_settings.quality = 88; img.save()
