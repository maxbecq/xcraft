"""The foot of the sanctuary's old trees in the grass (the user, 01/01: « L'enracinement des arbres dans le gazon n'est pas bien
fait, ça fait collé »): for each public/textures/sanctuaire-arbre-N.png, painted to its very roots, what lies under it (turned
earth, the stump's soft shadow) and what covers it (the earth the roots' ends sink in, tufts of grass, moss). Three columns,
a tree each; the top row goes over the tree, the bottom one under it (render/sanctuary.ts FOOT).
python tools/fx/pieds_arbres.py (numpy, scipy, pillow), from the repository's root."""
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

CW, CH = 640, 304  # a cell
# What a cell covers of its tree's picture: 1.3 times its width, from 0.12 of its height under its foot to 0.45 over it.
ACROSS, LOW, HIGH = 1.3, -0.12, 0.45
SS = 3


def noise(shape, scale, seed):
    r = np.random.RandomState(seed)
    out = np.zeros(shape)
    for k, a in ((1, 1), (2, 0.5), (4, 0.25)):
        g = r.rand(int(shape[0] * k / scale) + 3, int(shape[1] * k / scale) + 3)
        out += a * nd.zoom(g, (shape[0] / (g.shape[0] - 1) * 1.1, shape[1] / (g.shape[1] - 1) * 1.1), order=3)[: shape[0], : shape[1]]
    return np.clip(out / 1.75, 0, 1)


def over(a, b):
    """b over a, both straight RGBA floats."""
    al = b[..., 3:] + a[..., 3:] * (1 - b[..., 3:])
    rgb = (b[..., :3] * b[..., 3:] + a[..., :3] * a[..., 3:] * (1 - b[..., 3:])) / np.maximum(al, 1e-6)
    return np.concatenate([rgb, al], -1)


def flat(rgb, alpha):
    return np.concatenate([np.broadcast_to(np.array(rgb, float) / 255, alpha.shape + (3,)) if np.ndim(rgb) == 1 else rgb, alpha[..., None]], -1)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def earth(shape, seed):
    """Turned earth: clods lit from above, a little moss in it."""
    n = noise(shape, 11, seed) * 0.6 + noise(shape, 5, seed + 1) * 0.4
    light = np.clip((n - np.roll(n, -2, 0)) * 7 + 0.5, 0, 1)[..., None]
    rgb = np.array([40, 36, 24]) * (1 - light) + np.array([92, 82, 56]) * light
    green = (smooth(noise(shape, 26, seed + 2), 0.5, 0.68) * 0.6)[..., None]
    return (rgb * (1 - green) + np.array([58, 78, 42]) * (0.6 + 0.6 * light) * green) / 255


def tuft(d, x, y, size, r):
    """A tuft of grass, its foot at (x, y)."""
    for k in range(r.randint(7, 11)):
        lean = r.uniform(-1, 1)
        tall = size * r.uniform(0.55, 1) * (1 - 0.35 * abs(lean))
        bx, wide = x + r.uniform(-0.28, 0.28) * size, size * r.uniform(0.045, 0.08)
        tip = (bx + lean * size * 0.55, y - tall)
        mid = (bx + lean * size * 0.18, y - tall * 0.6)
        t = r.random()
        c = tuple(int(a + (b - a) * t) for a, b in zip((34, 54, 28), (78, 108, 54)))
        y0 = y + r.uniform(-0.05, 0.08) * size
        d.polygon([tuple(v * SS for v in p) for p in ((bx - wide, y0), (mid[0] - wide * 0.8, mid[1]), tip, (mid[0] + wide * 0.8, mid[1]), (bx + wide, y0))], fill=c + (255,))


def foot(kind):
    pic = Image.open(f'public/textures/sanctuaire-arbre-{kind}.png').convert('RGBA')
    w, h = pic.size
    # the tree as it lies in the cell
    cell = Image.new('RGBA', (round(w * ACROSS), round(h * (HIGH - LOW))))
    cell.paste(pic.crop((0, round(h * (1 - HIGH)), w, h)), (round(w * (ACROSS - 1) / 2), 0))
    cell = cell.resize((CW, CH), Image.LANCZOS)
    wood = np.asarray(cell)[..., 3] > 127
    lab, n = nd.label(wood)
    wood = lab == 1 + np.argmax([np.sum(lab == i + 1) for i in range(n)])
    # how far along the wood each point is from the trunk; the ends are where that is the greatest
    far = np.where(wood, np.inf, np.nan)
    now = np.zeros_like(wood)
    now[:4] = wood[:4]
    step = 0
    done = now.copy()
    while now.any():
        far[now] = step
        now = nd.binary_dilation(now, np.ones((3, 3))) & wood & ~done
        done |= now
        step += 1
    f = np.nan_to_num(far, nan=-1, posinf=-1)
    peak = (nd.maximum_filter(f, 31) == f) & (f > 0)
    lp, n = nd.label(peak)
    ends = [(int(x), int(y)) for y, x in nd.center_of_mass(peak, lp, range(1, n + 1))]
    ends = [(x, y) for x, y in ends if y > CH * 0.16]
    # the roots on the sides part into smaller ends: all of them
    lp, n = nd.label((nd.maximum_filter(f, 13) == f) & (f > 0))
    forks = [(int(x), int(y)) for y, x in nd.center_of_mass(lp > 0, lp, range(1, n + 1))]
    ends += [(x, y) for x, y in forks if CH * 0.16 < y < CH * 0.45 and abs(x - CW / 2) > CW * 0.2 and all(math.hypot(x - a, y - b) > 14 for a, b in ends)]
    yy, xx = np.mgrid[:CH, :CW]
    shape = (CH, CW)
    rough = noise(shape, 16, 5 + kind)
    low = smooth(yy, CH * 0.2, CH * 0.44)  # nothing round the trunk itself
    # how near a root's end, the ends high on the sides too
    tips = np.ones(shape, bool)
    for x, y in ends:
        tips[y, x] = False
    tip = nd.distance_transform_edt(tips, sampling=(1.5, 1))
    # the last of each root, along its wood
    last = np.zeros(shape, bool)
    for x, y in ends:
        last |= wood & (np.hypot(xx - x, yy - y) < (30 if y > CH * 0.45 else 44)) & (f > f[y, x] - (22 if y > CH * 0.45 else 36))

    # --- under: shadow, earth
    thick = nd.gaussian_filter((wood * low).astype(float), 3)
    away = nd.distance_transform_edt(~(wood & (low > 0.3)))
    soil = np.maximum(smooth(away + (rough - 0.5) * 38, 34, 8) * low, smooth(tip + (rough - 0.5) * 30, 52, 22))
    under = flat(earth(shape, 40 + kind) * 0.72, soil * 0.95)
    shade = np.clip(nd.gaussian_filter(np.roll(thick, 9, 0), (9, 13)) * 1.5, 0, 1)
    wide = np.clip(nd.gaussian_filter(np.roll(thick, 12, 0), (24, 40)) * 1.9, 0, 1)
    under = over(under, flat((6, 12, 8), np.clip(shade * 0.9 + wide * 0.75, 0, 0.94)))

    # --- over: the ends sunk, moss, tufts
    bury = np.zeros(shape)
    for x, y in ends:
        size = 28 if y > CH * 0.55 else 23
        d = np.hypot((xx - x) / 1.35, (yy - y - 3) / 0.72)
        bury = np.maximum(bury, smooth(d + (rough - 0.5) * 22, size, size * 0.45))
    bury = np.maximum(bury, np.clip(nd.gaussian_filter(nd.binary_dilation(last, iterations=4).astype(float), 3) * 1.25 - 0.1, 0, 1))
    top = flat(earth(shape, 60 + kind) * 0.85, bury)
    most = np.nanmax(np.where(np.isfinite(far), far, np.nan))
    moss = wood * smooth(f, most * 0.45, most * 0.8) * smooth(noise(shape, 9, 80 + kind), 0.42, 0.6)
    top = over(flat(np.array([66, 92, 44]), nd.gaussian_filter(moss * 0.75, 0.8)), top)
    r = random.Random(7 + kind)
    spots = []
    for x, y in ends:
        for _ in range(4):
            spots.append((x + r.uniform(-26, 26), y + r.uniform(2, 15), r.uniform(20, 38)))
    # along the roots' lower side
    edge = [(x, y) for y, x in zip(*np.nonzero(wood & ~np.roll(wood, -1, 0) & (yy > CH * 0.45)))]
    r.shuffle(edge)
    kept = []
    for x, y in edge:
        if all(math.hypot(x - a, (y - b) * 1.6) > 24 for a, b in kept):
            kept.append((x, y))
            if r.random() < 0.75:
                spots.append((x + r.uniform(-4, 4), y + r.uniform(1, 6), r.uniform(15, 29)))
    blades = Image.new('RGBA', (CW * SS, CH * SS))
    d = ImageDraw.Draw(blades)
    for x, y, s in sorted(spots, key=lambda p: p[1]):
        tuft(d, x, min(y, CH - 4), s, r)
    b = np.asarray(blades.resize((CW, CH), Image.BOX)).astype(float)
    a = b[..., 3:] / 255
    blades = np.concatenate([b[..., :3] / 255, a], -1)
    # (a thin shadow at the blades' feet)
    top = over(top, flat((10, 18, 10), np.clip(nd.gaussian_filter(np.roll(a[..., 0], 3, 0), 3) * 0.55, 0, 0.5)))
    top = over(top, blades)
    # nothing cut by the cell's own edge
    rim = np.minimum.reduce([xx, CW - 1 - xx, CH - 1 - yy]) / 10
    for layer in (top, under):
        layer[..., 3] *= np.clip(rim, 0, 1)
        layer[layer[..., 3] < 0.03, :3] = np.array([44, 52, 32]) / 255  # (what the thin edges are mixed with, far off)
    return top, under, np.asarray(cell)


feet = [foot(k) for k in range(3)]
sheet = np.concatenate([np.concatenate([f[i] for f in feet], 1) for i in (0, 1)], 0)
Image.fromarray((np.clip(sheet, 0, 1) * 255).round().astype('uint8')).save('public/textures/sanctuaire-pieds.webp', quality=88, method=6, exact=True)
if sys.argv[1:]:  # a look at it, laid on grass
    look = []
    for top, under, tree in feet:
        g = flat((44, 66, 40), np.ones((CH, CW)))
        t = tree / 255.0
        look.append(np.concatenate([over(g, t)[..., :3], over(over(over(g, under), t), top)[..., :3]], 0))
    Image.fromarray((np.concatenate(look, 1) * 255).astype('uint8')).save(sys.argv[1])
