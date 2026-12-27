"""The magma in the upper basalt's cracks, kept in its picture's alpha (1 - 0.6 x glow): the ground's glow follows the
picture's own cracks (src/terrain.ts basalt). python seams.py PICTURE.webp OUT.webp (numpy, scipy, Pillow)."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

rgb = np.asarray(Image.open(sys.argv[1]).convert('RGB'))
W = dict(mode='wrap')
light = nd.gaussian_filter(rgb.astype(float).mean(2) / 255, 0.8, **W)
ground = nd.median_filter(light[::4, ::4], size=31, **W).repeat(4, 0).repeat(4, 1)
# The cracks: much darker than the slabs about them, long, never a slab's soft shade.
dark = light < 0.42 * nd.gaussian_filter(ground, 8, **W)
h, w = dark.shape
tiled = np.tile(dark, (3, 3))
label, n = nd.label(tiled, structure=np.ones((3, 3)))
long = np.array([False] + [max(b[0].stop - b[0].start, b[1].stop - b[1].start) > 60 for b in nd.find_objects(label)])
tiled = long[label]
# Down the middle of each: a thread in the thin ones, a narrow stream in the wide ones, its light on their sides.
tiled = nd.gaussian_filter(nd.binary_closing(tiled, iterations=4).astype(float), 1.6) > 0.5
depth = nd.gaussian_filter(nd.distance_transform_edt(tiled), 1.2)
widest = nd.gaussian_filter(nd.maximum_filter(depth, size=17), 5) + 0.6
rng = np.random.default_rng(5)
swell = np.tile(nd.gaussian_filter(rng.random((h, w)), 22, **W), (3, 3))
swell = (swell - swell.mean()) / swell.std()  # fuller here, nearly dry there
core = np.clip((depth / widest - 0.42 + 0.1 * swell) * 3.2, 0, 1) * np.clip(depth / 1.2, 0, 1)
halo = 0.3 * np.clip(nd.gaussian_filter(core, 7) * 3.5, 0, 1)
glow = nd.gaussian_filter(np.maximum(core, halo), 0.7)[h:2 * h, w:2 * w]
alpha = 1 - 0.6 * np.clip(glow, 0, 1)
Image.fromarray(np.dstack([rgb, (alpha * 255).round().astype('uint8')])).save(sys.argv[2], quality=90, method=6, exact=True)
print('cracks', dark.mean().round(3), 'glow over a half', (glow > 0.5).mean().round(3))
