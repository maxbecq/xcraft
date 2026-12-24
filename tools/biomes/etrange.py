"""The strange world's grounds, for tools/biomes/textures.sh: pale dust, flat slabs half buried in it, bare dark rock, and a dark
crust whose cracks give a turquoise light, painted here (halo and dusted crumbs included), not left to the scene's lights.

Each picture is evened out, cut along its least visible path so that it repeats without a seam, and brought to one scale:
the dust neutral (its mean is MEAN), the planet's level colours tinting all three alike.

python etrange.py dust.ppm cracks.ppm out-dust.ppm out-plates.ppm out-cracks.ppm plates.ppm (three) out-rock.ppm rock.ppm (three)   (needs numpy: Blender's own Python has it)"""
import sys

import numpy as np

MEAN = 0.42  # linear
COLD = np.array([0.75, 0.8, 1.9])  # the bottom of a crack
ROCK = np.array([0.088, 0.062, 0.105])  # the bare rock (nearly black: 0.056, 0.044, 0.066)
LESS, FEWER = 0.67, 0.5  # how much of a wide crack's width goes, and from what noise on nearly all of it (a third: 0.33, 0.62)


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


def join(tail, head):
    """One strip out of two: `tail` giving way to `head` along the path where they differ least."""
    h, over = tail.shape[:2]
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
    return tail * (1 - k) + head * k


def wrap(a, over):
    """Repeats across x: the last `over` columns laid on the first ones."""
    w = a.shape[1]
    return np.concatenate([join(a[:, w - over:], a[:, :over]), a[:, over:w - over]], 1)


def beside(a, b, over=340):
    return np.concatenate([a[:, :-over], join(a[:, -over:], b[:, :over]), b[:, over:]], 1)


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


def nearest(seeds):
    """For each point the closest seed, row and column (wrapping, so counted past the edges), by jump flooding."""
    h, w = seeds.shape
    yy, xx = np.mgrid[:h, :w]
    by, bx = np.where(seeds, yy, 1e6), np.where(seeds, xx, 1e6)
    for step in [2 ** k for k in range(int(np.log2(max(h, w))), -1, -1)] + [1]:
        for dy in (-step, 0, step):
            for dx in (-step, 0, step):
                y, x = (np.roll(b, (dy, dx), (0, 1)) for b in (by, bx))
                y, x = y + h * np.round((yy - y) / h) * (y < 1e5), x + w * np.round((xx - x) / w) * (x < 1e5)
                near = (y - yy) ** 2 + (x - xx) ** 2 < (by - yy) ** 2 + (bx - xx) ** 2
                by, bx = np.where(near, y, by), np.where(near, x, bx)
    return by, bx


def narrow(a, dark, lit=0.0):
    """The wide black cracks drawn in, as black as before, some down to a hairline, and without their pale rims (the user, 24/12:
    « Il s'agissait moins d'atténuer les failles que de les réduire. »). The stone is pulled over them, so what branches off still
    meets them. `dark`: 1 down in a crack; the hairlines and what is `lit` stay as they are."""
    wide = (smooth(0.04, 0.22, blur(smooth(0.42, 0.7, blur(dark, 5)), 8)) * (1 - lit))[..., None]
    stone = blur(a * (1 - dark[..., None]), 12) / np.maximum(blur(1 - dark[..., None], 12), 0.02)
    a = a - wide * 0.85 * np.maximum(a - stone * 1.02, 0) * (1 - dark[..., None])
    h, w = dark.shape
    yy, xx = np.mgrid[:h, :w]
    # The rubble in a wide crack goes down in it: drawn in with it, it made a froth.
    solid = smooth(0.52, 0.6, blur(dark, 5)) * (1 - lit)
    deep = blur(a * dark[..., None] ** 6, 6) / np.maximum(blur(dark ** 6, 6), 0.02)[..., None]
    a = a + (deep - a) * (solid * (1 - dark))[..., None]
    by, bx = nearest(np.maximum(blur(dark, 1.2), solid) < 0.5)
    half = np.hypot(by - yy, bx - xx)  # how far the crack's edge is, from inside it
    top = np.max([np.roll(half, (y, x), (0, 1)) for y in range(-2, 3) for x in range(-2, 3)], 0)
    cy, cx = nearest((half >= top) & (half > 2.5))  # the middle of each wide crack
    at = cy.astype(int) % h, cx.astype(int) % w
    reach = blur(half, 0.8)[at]
    less = LESS + (0.9 - LESS) * smooth(FEWER, FEWER + 0.12, noise(dark.shape, 5, 21))
    less = (less * (1 - lit) * smooth(2.5, 5, blur(top, 3)))[at]
    far = np.hypot(yy - cy, xx - cx)
    edge, end = reach * (1 - less), reach * 3.5
    pull = np.where(far < edge, far / (1 - less), np.where(far < end, reach + (far - edge) * (end - reach) / np.maximum(end - edge, 1e-6), far)) - far
    pull = pull / np.maximum(far, 1e-6)
    y, x = yy + blur(pull * (yy - cy), 1.5), xx + blur(pull * (xx - cx), 1.5)
    j, i = np.floor(y).astype(int), np.floor(x).astype(int)
    v, u = (y - j)[..., None], (x - i)[..., None]
    pick = lambda dy, dx: a[(j + dy) % h, (i + dx) % w]
    return (pick(0, 0) * (1 - u) + pick(0, 1) * u) * (1 - v) + (pick(1, 0) * (1 - u) + pick(1, 1) * u) * v


dust, cracks = (load(p) for p in sys.argv[1:3])

dust = seamless(even(dust, 60))
dust = dust / dust.mean((0, 1)) * MEAN
# Its long cracks as dark and cold as the slabs' (the user, 24/12: « renforcer la couleur de certaines »): each
# point is read along eight directions, as a line runs on where a pebble's shadow stops; the hairlines are left as they were.
light = grey(dust)
line = smooth(0.8, 0.5, light / blur(light, 14))
wide = np.clip(blur(line, 1.5) * 1.8, 0, 1)
runs = np.max([np.mean([np.roll(wide, (round(d * np.sin(t)), round(d * np.cos(t))), (0, 1)) for d in range(-36, 37, 3)], 0) for t in np.arange(8) * np.pi / 8], 0)
line = np.clip(blur(line * smooth(0.5, 0.72, runs), 1.2) * 1.9, 0, 1)[..., None]
dust = dust * (1 - line) + MEAN * 0.13 * COLD * line
save(sys.argv[3], dust)

# A shelf of flat slate split as the dark crust is (the user, 24/12: « il faut que ça soit des dalles, avec un peu de
# relief, mais pas des rochers en 2D », then, of a paving with pale joints: « très régulières », « leur jointure sont grises »,
# « moins de relief que les fissures du sol »): hollow dark cracks, chipped edges, no light in them, its stone grey-blue.
def slate(plates):
    plates = np.maximum(even(plates, 110), 0.002)
    light = grey(plates)
    rel = light / np.median(light)
    hollow = smooth(0.55, 0.15, rel)
    lie = np.where(rel > 1.25, 1.25 + 0.5 * np.tanh((rel - 1.25) / 0.8), rel)
    # The widest cracks, those alone, a little narrower and less black (the user, 24/12: « Atténuer peut être un petit peu »).
    big = smooth(0.05, 0.25, blur(smooth(0.62, 0.85, blur(hollow, 8)), 9))
    kept = smooth(0.6, 0.8, blur(hollow, 2.5))
    lie = np.maximum(lie, 0.62 * big * (hollow - kept).clip(0, 1))
    hollow = hollow * (1 - big) + np.minimum(hollow, kept) * big
    # The painted edges a little stronger, lit from the game's light (it comes from the picture's left).
    high = blur(1 - hollow, 2.5)
    slope = (np.roll(high, -3, 1) - np.roll(high, 3, 1)) + 0.35 * (np.roll(high, 3, 0) - np.roll(high, -3, 0))
    lie = np.maximum(lie * (1 + np.clip(slope * 1.1, -0.4, 0.45)), 0.05) * (0.9 + 0.2 * noise(light.shape, 4, 9))
    # Down in the cracks: the near side in shadow, the far one catching the light, the picture's own grit at the bottom; a cold dark, as black
    # turned a flat brown under the game's sun.
    deep = blur(hollow, 5)
    down = np.clip(0.05 + 0.45 * rel + 0.45 * np.clip(slope, 0, 1) - 0.07 * smooth(0.5, 1, deep) + 0.065 * big, 0.03, 0.6)
    hue = plates / light[..., None]
    hue = 1 + (np.clip(hue / np.median(hue, (0, 1)), 0.7, 1.4) - 1) * (0.3 * (1 - hollow))[..., None]
    stone = lie[..., None] * hue
    return MEAN * 0.95 * (stone * (1 - hollow[..., None]) + down[..., None] * COLD * hollow[..., None])


def sewn(paint, paths):
    """Three pictures and one of them turned over, sewn into a large one: with one alone, its widest cracks came back three times along a bridge."""
    turn = lambda x: x.transpose(1, 0, 2)
    a, b, c = (paint(load(p)) for p in paths)
    d = paint(load(paths[0])[::-1])
    return seamless(turn(beside(turn(beside(a, b)), turn(beside(c, d)))), 300)


slabs = sewn(slate, sys.argv[6:9])
save(sys.argv[4], narrow(slabs, smooth(0.55, 0.3, grey(slabs) / MEAN)))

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
lit = lit * smooth(0.08, 0.3, blur(lit, 6) * 3)  # a crack is lit or it is dark: a faint glimmer read as a pale one
crumbs = np.clip(rel, 0.4, 1.6)  # the light catches the lips and the grains round the crack
lit = lit / (1 + 5 * blur(lit, 14))  # calmer where many cracks meet: those stars drew the eye (the user, 24/12)
halo = (blur(lit, 5) * 1.1 + blur(lit, 20) * 2.4) * crumbs ** 1.6
teal, core = np.array([0.05, 0.52, 0.55]), np.array([0.12, 0.68, 0.68])
hot = np.clip(blur(lit, 1) * 1.2, 0, 1)[..., None]
# Down in a crack the halo only shows close to the light itself: it filled the unlit ones with a pale green, beside the slabs'
# (the user, 24/12: « un peu pale et atténuer en comparaison »). The main ones are the darkest, the hairlines stay faint.
inside = blur(dark, 1)
halo = halo * (1 - inside * (1 - 0.8 * smooth(0.08, 0.25, blur(lit, 3))))
main = (inside * (0.6 + 0.4 * smooth(0.05, 0.14, wide)))[..., None]
crust = crust * (1 - main) + MEAN * 0.05 * COLD * main
save(sys.argv[5], narrow(crust * (1 - hot) + core * hot + teal * halo[..., None] * (1 - hot), inside, smooth(0.01, 0.06, blur(lit, 6))))


# Bare rock, very dark, violet-brown, one lumpy mass that carries the cliff on (the user, 24/12: « Il nous manque un troisième sol plus
# rocheux et sombre de ce type. »): its cracks filled up to shallow folds, its ledges' painted light kept.
def boulder(rock):
    rock = np.maximum(even(rock, 90, 0.15), 0.002)
    rel = grey(rock) / np.median(grey(rock))
    rel = np.where(rel < 0.6, 0.6 - (0.6 - rel) * 0.45, rel) ** 1.7  # its lumps stronger, for the game's distance
    rel = np.where(rel > 1.8, 1.8 + 1.2 * np.tanh((rel - 1.8) / 1.5), rel)
    tone = 0.85 + 0.3 * noise(rel.shape, 5, 33)
    warm = noise(rel.shape, 7, 34)[..., None]  # browner here, more violet there
    return (rel * tone)[..., None] * (ROCK * (1 - warm) + ROCK * np.array([1.15, 1.0, 0.8]) * warm)


save(sys.argv[9], sewn(boulder, sys.argv[10:13]))
