"""Gaïa's embroidered vines (the user 03/12: the plant pattern on her robe, ugly and blurred, to be redone sharp and all the
way round): ivy stems climbing out of the forest at the hem, five-lobed leaves with a dark outline and a light midrib,
curling tendrils, thinning out towards the sash. A band unrolled round the bell: x the angle (0 and 1 the middle of her
back, 0.5 her front), y from the sash (top) down to the forest (bottom); it wraps round seamlessly. RGBA, the alpha
the embroidery. gaia-xd.py lays it on the bell's cloth.
Usage: python3 gaia-vines.py out.png"""
import math
import random
import sys

from PIL import Image, ImageDraw

# Drawn on a small band, each unit SS pixels, and saved at OUT: a leaf about 0.15 of a model unit across on the bell
# (at 4096 for the whole band, 0.05: threads, 03/12).
W, H = 1170, 440
SS = 7
OUT = (4096, 1540)
random.seed(4)
img = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
g = ImageDraw.Draw(img)

STEM = (58, 84, 34, 255)
OUTLINE = (22, 52, 22, 255)
VEIN = (128, 170, 92, 255)
GREENS = [(46, 104, 42), (62, 124, 50), (36, 88, 40), (78, 136, 58), (52, 112, 46)]


def wrap(points):
    """The same shape at x and one band-width either side: the seam at her back does not cut it."""
    for dx in (-W, 0, W):
        yield [((x + dx) * SS, y * SS) for x, y in points]


def line(points, width, col):
    for p in wrap(points):
        g.line(p, fill=col, width=max(1, round(width * SS)), joint="curve")
        r = width * SS / 2
        for x, y in (p[0], p[-1]):
            g.ellipse((x - r, y - r, x + r, y + r), fill=col)


def lobes(a):
    return (0.8 + 0.2 * math.cos(5 * a)) * (1 - 0.45 * math.exp(-((abs(a) - math.pi) ** 2) / 0.12))


def leaf(x, y, d, s):
    """An ivy leaf, its stalk at x, y, pointing along angle d, s across."""
    cx, cy = x + math.cos(d) * s * 0.55, y + math.sin(d) * s * 0.55
    pts = []
    for k in range(48):
        a = -math.pi + 2 * math.pi * k / 48
        r = lobes(a) * s * 0.6
        u, w = math.cos(a) * r, math.sin(a) * r
        pts.append((cx + math.cos(d) * u - math.sin(d) * w, cy + math.sin(d) * u + math.cos(d) * w))
    fill = random.choice(GREENS) + (255,)
    for p in wrap(pts):
        g.polygon(p, fill=fill, outline=OUTLINE, width=max(1, round(1.6 * SS)))
    line([(x, y), (cx + math.cos(d) * s * 0.45, cy + math.sin(d) * s * 0.45)], 1.4, VEIN)
    for side in (-1, 1):  # two side veins
        a = d + side * 1.1
        line([(cx, cy), (cx + math.cos(a) * s * 0.32, cy + math.sin(a) * s * 0.32)], 1.0, VEIN)


def tendril(x, y, d, turn, length):
    """A thin curl: on, then winding tighter into a small spiral."""
    pts, a = [(x, y)], d
    step = 3.0
    for i in range(int(length / step)):
        k = i * step / length
        a += turn * (0.02 + 0.25 * k ** 3)
        x, y = x + math.cos(a) * step, y + math.sin(a) * step
        pts.append((x, y))
    line(pts, 1.6, STEM)


def shoot(x, y, a, length):
    """A short side shoot off a stem, a few leaves on it: the ivy thicker low down."""
    pts, leaves = [(x, y)], []
    for i in range(int(length / 6)):
        a += random.uniform(-0.12, 0.12)
        x, y = x + math.cos(a) * 6, y + math.sin(a) * 6
        pts.append((x, y))
        if i % 3 == 2:
            leaves.append((x, y, a + random.choice((-1, 1)) * random.uniform(0.8, 1.2), random.uniform(26, 36)))
    line(pts, 2.4, STEM)
    for args in leaves:
        leaf(*args)
    leaf(x, y, a, 22)


def vine(x, top):
    """A stem from below the band's bottom edge up to `top`, swaying; leaves on alternate sides, tendrils now and then."""
    y, a = H + 20, -math.pi / 2 + random.uniform(-0.25, 0.25)
    pts, side, since, later = [(x, y)], 1, 0.0, []  # leaves and tendrils drawn over the stem
    sway = random.uniform(0.02, 0.05) * random.choice((-1, 1))
    while y > top:
        a += sway * math.sin(y / random.uniform(60, 90)) + random.uniform(-0.04, 0.04)
        a = max(-math.pi / 2 - 0.7, min(-math.pi / 2 + 0.7, a))
        x, y = x + math.cos(a) * 6, y + math.sin(a) * 6
        pts.append((x, y))
        since += 6
        rise = (H - y) / (H - top)  # 0 at the bottom, 1 at its top
        if since > 26 + 18 * rise:
            since = 0
            side = -side
            s = (46 - 22 * rise) * random.uniform(0.85, 1.15)
            later.append((leaf, (x, y, a + side * random.uniform(0.9, 1.3), s)))
            if random.random() < 0.22:
                later.append((tendril, (x, y, a + side * 0.6, -side, random.uniform(50, 90))))
            elif random.random() < 0.18 * (1 - rise):
                later.append((shoot, (x, y, a + side * random.uniform(0.5, 0.9), random.uniform(40, 80))))
    width = lambda i: 6.5 - 4.5 * i / max(1, len(pts) - 1)
    for i in range(len(pts) - 1):
        line(pts[i:i + 2], width(i), STEM)
    for f, args in later:
        f(*args)
    leaf(x, y, a, 18)  # the bud at its tip
    tendril(x, y, a + 0.5, random.choice((-1, 1)), 60)


# Thick low down, fewer reaching up to the sash (the band's top 0.08): the forest climbing her robe and thinning out
# (the user 03/12: fuller, and higher, up towards the sash).
for i in range(30):
    x = (i + random.uniform(0.1, 0.9)) * W / 30
    vine(x, H * random.choice((0.1, 0.11, 0.13, 0.16, 0.2, 0.25, 0.32, 0.42)))
# Small sprigs between them, more of them low down.
for i in range(60):
    x, y = random.uniform(0, W), H - H * 0.75 * random.random() ** 1.6
    leaf(x, y, -math.pi / 2 + random.uniform(-1, 1), random.uniform(20, 32))

img.resize(OUT, Image.LANCZOS).save(sys.argv[1])
