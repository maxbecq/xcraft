# blender -b -P orbe-texture.py  →  textures/orbe-coeur.jpg : surface de la sphère d'énergie, 512 x 256, en longitude et latitude.
# Cellules de Voronoï calculées sur la sphère elle-même : pas de raccord en longitude ni de pincement visible aux pôles.
# Aspect cristallin : chaque cellule a sa teinte, ses bords sont clairs et fondus. En jeu, faire glisser ou déformer les UV pour la convection.
import bpy, os
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); W, H = 512, 256; rng = np.random.default_rng(3)
P = rng.normal(size=(70, 3)); P /= np.linalg.norm(P, axis=1)[:, None]; teinte = rng.random(70)
lon = (np.arange(W) + 0.5) / W * 2 * np.pi; lat = ((np.arange(H) + 0.5) / H - 0.5) * np.pi
D = np.stack([np.cos(lat)[:, None] * np.cos(lon)[None, :], np.cos(lat)[:, None] * np.sin(lon)[None, :], np.sin(lat)[:, None] * np.ones(W)[None, :]], -1)
d = np.arccos(np.clip(D @ P.T, -1, 1)); o = np.argsort(d, -1)[..., :2]
d1, d2 = np.take_along_axis(d, o[..., :1], -1)[..., 0], np.take_along_axis(d, o[..., 1:2], -1)[..., 0]
bord = np.clip(1 - (d2 - d1) / 0.09, 0, 1) ** 2; coeur = np.clip(1 - d1 / 0.45, 0, 1); t = teinte[o[..., 0]]
rgb = np.stack([c0 + dc * (t - 0.5) + 0.12 * coeur + (1 - c0) * 0.9 * bord for c0, dc in ((0.2, 0.16), (0.72, 0.16), (0.9, 0.08))], -1)
img = bpy.data.images.new("orbe-coeur", W, H, alpha=False)
img.pixels = np.concatenate([np.clip(rgb, 0, 1), np.ones((H, W, 1))], -1).astype(np.float32).ravel()
img.filepath_raw = os.path.join(here, "textures", "orbe-coeur.jpg"); img.file_format = "JPEG"; bpy.context.scene.render.image_settings.quality = 88; img.save()
