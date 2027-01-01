"""The dead trees' base for the image tool (backlog 690): arbres.py's render with its earth cut to a ragged patch, on flat teal.
motte.py <folder> <name>: <name>-base.png + -genre.png in, <name>-decoupe.png (its alpha is the game's) and <name>-a-peindre.png out."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
D, n = sys.argv[1:3]; gen = np.random.default_rng(7)
a = np.asarray(Image.open(f'{D}/{n}-base.png').convert('RGBA'), np.float32) / 255; g = np.asarray(Image.open(f'{D}/{n}-genre.png').convert('RGBA'), np.float32) / 255
def blur(x, r): return np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def noise(r): x = blur(gen.random(a.shape[:2]).astype(np.float32), r); return (x - x.mean()) / x.std()
wood = g[..., 0] * g[..., 3]
ox, oy, px, ra, rb = json.load(open(f'{D}/{n}.json'))  # where the foot stands on the picture, the patch's reach
yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]; u, v = (xx - ox) / px * 2 ** 0.5, (yy - oy) / px / 0.5736 * 2 ** 0.5
e = np.hypot((u + v) / 2 / ra, (v - u) / 2 / rb)
rim = np.clip((1.02 - e + noise(26) * 0.07 + noise(7) * 0.05) * 5, 0, 1); rim = rim * rim * (3 - 2 * rim)
alpha = np.maximum(wood, g[..., 3] * rim) * (a[..., 3] > 0)
speck = 1 + 0.25 * noise(3) * (1 - wood) + 0.2 * noise(12) * (1 - wood)
rgb = np.clip(a[..., :3] * speck[..., None], 0, 1); o = np.dstack([rgb, alpha]); im = Image.fromarray((o * 255).astype(np.uint8), 'RGBA'); im.save(f'{D}/{n}-decoupe.png')
bg = Image.new('RGBA', im.size, (31, 69, 71, 255)); bg.alpha_composite(im); bg.convert('RGB').save(f'{D}/{n}-a-peindre.png')
