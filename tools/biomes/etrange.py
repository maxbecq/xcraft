"""The strange world's three grounds, for tools/biomes/textures.sh: pale dust, flat slabs half buried in it, and a dark
crust whose cracks give a turquoise light, painted here (halo and dusted crumbs included), not left to the scene's lights.

Each picture is evened out, cut along its least visible path so that it repeats without a seam, and brought to one scale:
the dust neutral (its mean is MEAN), the planet's level colours tinting all three alike.

python etrange.py dust.ppm plates.ppm cracks.ppm out-dust.ppm out-plates.ppm out-cracks.ppm   (needs numpy: Blender's own Python has it)"""
import sys

import numpy as np

MEAN = 0.42  # linear


def load(path):
    data = open(path, 'rb').read()
    _, w, h, _, body = data.split(None, 4) if data[data.index(b'255') + 4:] else None
    raw = np.frombuffer(data[len(data) - int(w) * int(h) * 3:], np.uint8).reshape(int(h), int(w), 3) / 255
    return np.where(raw <= 0.04045, raw / 12.92, ((raw + 0.055) / 1.055) ** 2.4)


def save(path, a):
    a = np.clip(a, 0, 1)
    a = np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
    with open(path, 'wb') as f:
        f.write(b'P6 %d %d 255\n' % (a.shape[1], a.shape[0]) + (a * 255 + 0.5).astype(np.uint8).tobytes())


def blur(a, r):
    """Wrapping gaussian, r in pixels."""
    h, w = a.shape[:2]
    g = np.exp(-2 * (np.pi * r) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.fftfreq(w)[None] ** 2))
    return np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (g if a.ndim == 2 else g[..., None]), axes=(0, 1)).real


def wrap(a, over):
    """Repeats across x: the last `over` columns laid on the first ones, cut along the path where the two differ least."""
    h, w = a.shape[:2]
    head, tail = a[:, :over], a[:, w - over:]
    cost = ((head - tail) ** 2).sum(2)
    total = cost.copy()
    for y in range(1, h):
        up = np.pad(total[y - 1], 1, constant_values=np.inf)
        total[y] += np.minimum(np.minimum(up[:-2], up[1:-1]), up[2:])
    x = int(total[-1].argmin())
    cut = np.zeros(h, int)
    for y in range(h - 1, -1, -1):
        cut[y] = x
        if y:
            lo = max(0, x - 1)
            x = lo + int(total[y - 1, lo:x + 2].argmin())
    k = np.clip((np.arange(over)[None] - cut[:, None]) / 6 + 0.5, 0, 1)[..., None]
    return np.concatenate([tail * (1 - k) + head * k, a[:, over:w - over]], 1)


def seamless(a, over=150):
    return wrap(wrap(a, over).transpose(1, 0, 2), over).transpose(1, 0, 2)


def even(a, r, keep=0.0):
    """Without the picture's own broad light and dark, nor its broad shifts of hue."""
    pad = np.concatenate([a, a[::-1]], 0)
    pad = np.concatenate([pad, pad[:, ::-1]], 1)
    broad = blur(pad, r)[:a.shape[0], :a.shape[1]]
    return a / broad ** (1 - keep) * a.mean((0, 1)) ** (1 - keep)


def noise(shape, cells, seed):
    n = blur(np.random.default_rng(seed).normal(size=shape), shape[0] / cells / 2)
    return (n - n.min()) / (n.max() - n.min())


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def grey(a):
    return a @ np.array([0.3, 0.59, 0.11])


dust, plates, cracks = (load(p) for p in sys.argv[1:4])

dust = seamless(even(dust, 60))
dust = dust / dust.mean((0, 1)) * MEAN
save(sys.argv[4], dust)

# Flat slabs seen from above (the user, 24/12: « il faut que ça soit des dalles, avec un peu de relief, mais pas des
# rochers en 2D »): their stone a little darker than the dust, their joints calmed, neither white nor black.
plates = np.maximum(seamless(even(plates, 200, 0.25)), 0.01)
light = grey(plates)
rel = light / np.median(light)
calm = np.where(rel > 1.12, 1.12 + 0.35 * np.tanh((rel - 1.12) / 0.9), np.where(rel < 0.8, 0.8 * (rel / 0.8) ** 0.62, rel))
hue = plates / light[..., None]
hue = np.clip(hue / np.median(hue, (0, 1)), 0.7, 1.4)
# The joints: what is far paler or far darker than the slabs, in lines; filled with the dust, sunk a little.
joint = np.clip(blur(np.maximum(smooth(1.2, 1.5, rel), smooth(0.5, 0.25, rel)), 1.2), 0, 1)
high = blur(1 - joint, 2.2) * 0.6 + blur(1 - joint, 6) * 0.4
lie = np.clip(calm, 0.72, 1.14) * (1 - joint) + 0.98 * joint
# Low relief, painted: worn edges lit from the game's light (it comes from the picture's left), a short soft shade behind them.
slope = (np.roll(high, -2, 1) - np.roll(high, 2, 1)) + 0.35 * (np.roll(high, 2, 0) - np.roll(high, -2, 0))
lie = lie * (1 + np.clip(slope * 2.5, -0.5, 0.42)) * (0.64 + 0.36 * high)
hue = 1 + (hue - 1) * (0.55 * (1 - joint))[..., None]
plates = MEAN * 0.92 * lie[..., None] * hue
save(sys.argv[5], plates)

cracks = seamless(even(cracks, 160))
light = grey(cracks)
rel = light / blur(light, 40)
dark = smooth(0.42, 0.12, rel)  # inside a crack
wide = blur(dark, 7)
crust = cracks * (np.clip(rel, 0.02, 9) ** -0.3)[..., None]  # calmer lips
crust = crust / crust.mean((0, 1)) * MEAN
crust = (crust * 0.72 + grey(crust)[..., None] * 0.28) * np.array([0.60, 0.58, 0.74])  # darker than the dust, more violet
# Lit in places: strong along the wide cracks, thinner and thinner down the branches, then dark cracks only.
# The light a thread at the bottom of each crack, never its whole width.
where = 0.3 + 0.7 * smooth(0.25, 0.75, noise(light.shape, 2.6, 5))
near = blur(dark, 4)
most = near
for r in (1, 2, 4, 6):
    most = np.max([np.roll(most, (y * r, x * r), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1)], 0)
thread = dark * smooth(0.6, 0.97, near / np.maximum(most, 0.12))
lit = thread * (where * (0.4 + 0.6 * smooth(0.04, 0.22, wide))) ** 2.1
crumbs = np.clip(rel, 0.4, 1.6)  # the light catches the lips and the grains round the crack
lit = lit / (1 + 5 * blur(lit, 14))  # calmer where many cracks meet: those stars drew the eye (the user, 24/12)
halo = (blur(lit, 5) * 1.1 + blur(lit, 20) * 2.4) * crumbs ** 1.6
teal, core = np.array([0.05, 0.52, 0.55]), np.array([0.12, 0.68, 0.68])
hot = np.clip(blur(lit, 1) * 1.2, 0, 1)[..., None]
crust = crust * (1 - 0.6 * blur(dark, 1))[..., None]
save(sys.argv[6], crust * (1 - hot) + core * hot + teal * halo[..., None] * (1 - hot))
