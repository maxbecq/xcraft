"""The drawn flames' sheet (public/textures/fx-flammes.jpg, on black, for additive) in blue for the Isdaris and in green
for the Dieux: same flames, picture by picture, their light turned into opacity so they show over white marble, where
light added to white stays white. Run from the repo's root, with numpy and Pillow."""
import numpy as np
from PIL import Image

src = np.asarray(Image.open('public/textures/fx-flammes.jpg').convert('RGB')).astype(float)
a = src.max(2)
r, g, b = np.moveaxis(src / np.maximum(a, 1)[..., None], 2, 0)
a = np.clip((a - 6) / 249, 0, 1) ** 0.6  # the black's own noise left out; the thin parts firmer, or the sand turns them violet
heart = np.clip((b - 0.5) / 0.4, 0, 1)  # nearly white, as the orange one's
for name, rgb in {
    'bleu': (0.3 * b + 0.55 * heart, 0.33 + 0.3 * g + 0.3 * heart, r),
    'vert': (0.3 * g + 0.6 * b, 0.62 + 0.3 * g, 0.1 + 0.6 * b),
}.items():
    out = np.dstack([*(np.clip(c, 0, 1) for c in rgb), a])
    Image.fromarray((out * 255).round().astype('uint8'), 'RGBA').save(f'public/textures/fx-flammes-{name}.webp', quality=88, method=6)
