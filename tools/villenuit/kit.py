"""Cuts the live night city's painting into elements that repeat, at the painting's own
definition, and draws the board that shows each one three times in a row.

The painting is one picture seen from the game's fixed camera, so a wall along a map axis
slants by sin 35 across the screen. A wall element is stored straightened: each column is
slid by a whole number of pixels (nothing is resampled), its storeys come out level, and
sliding the columns back puts it on any wall of the same side. Ground elements stay as seen.
Front-facing walls do not exist in the painting: they come from the city's unused frontal
paintings, reduced (never enlarged) and toned to the live walls.

  python3 kit.py cut <out dir> <mosaic.png> <frontal paintings dir>
  python3 kit.py board <out dir> <board.jpg>
  python3 kit.py check

<mosaic.png> is the whole painting pasted together (24 x 14 pictures of 1024); cut only where
its finest level exists, the rest of the mosaic is enlarged. Needs numpy, scipy.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, gaussian_filter1d, grey_opening

Image.MAX_IMAGE_PIXELS = None
K = np.sin(np.radians(35))
TILE_X = 80 / np.sqrt(2)          # one map tile along an axis: this many pixels across...
TILE_Y = TILE_X * K               # ...and this many down
OV = 28                           # width of the overlap where a seam may wander

# Walls and shop rows, straightened. side, x0, x1, xc (the column whose y is true), y0, y1,
# then 'x' (repeats along the wall) or 'xy' (its storeys also stack), 'j' = has slab joints,
# whose spacing the repeat must keep; the last pair bounds the repeat's width.
WALLS = {
    'etage-allume-a':   ('S', 9050, 9390, 9400, 3850, 4230, 'xy', (200, 310)),
    'etage-allume-b':   ('S', 7560, 7930, 7940, 4700, 5330, 'xy', (220, 340)),
    'etage-mixte':      ('S', 16842, 17198, 16900, 4885, 5455, 'xy', (200, 328)),
    'etage-magenta':    ('E', 6335, 6735, 6350, 6000, 6350, 'xy', (200, 370)),
    'etage-sombre-a':   ('E', 6735, 7115, 6740, 5480, 6035, 'xy', (220, 350)),
    'etage-sombre-b':   ('E', 9405, 9725, 9400, 3850, 4135, 'xy', (180, 290)),
    'couronne-corbeaux': ('S', 9050, 9390, 9400, 3775, 3850, 'x', (160, 310)),
    'couronne-large':   ('S', 7560, 7930, 7940, 4635, 4710, 'x', (180, 340)),
    'couronne-cyan':    ('E', 9405, 9725, 9400, 3785, 3870, 'x', (160, 290)),
    'couronne-garde-corps': ('E', 5950, 6330, 5940, 6060, 6222, 'x', (180, 350)),
    'boutiques-auvent-rouge': ('S', 9905, 10480, 9900, 3630, 4190, 'xj', (330, 540)),
    'boutiques-enseigne-rouge': ('S', 5075, 5345, 5340, 5465, 5695, 'x', (150, 240)),
    'boutiques-porte-neon': ('S', 7562, 7925, 7940, 5345, 5635, 'xj', (200, 335)),
    'boutiques-neons':  ('S', 12487, 12850, 12860, 3185, 3455, 'xj', (200, 335)),
    'boutiques-vitrines': ('S', 16840, 17200, 16900, 5440, 5880, 'xj', (200, 330)),
    'boutiques-dalles': ('S', 17570, 17880, 17600, 6090, 6480, 'xj', (160, 285)),
    'boutiques-basses': ('E', 9230, 9860, 9200, 4900, 5380, 'xj', (330, 600)),
    'boutiques-cyan':   ('E', 5965, 6335, 5940, 6697, 6875, 'xj', (200, 340)),
    'boutiques-grand-auvent': ('E', 6342, 6720, 6350, 6370, 6640, 'xj', (200, 350)),
    'boutiques-armurerie': ('E', 5336, 5655, 5340, 5470, 5745, 'xj', (200, 290)),
    'galerie-a':        ('S', 7640, 7945, 7600, 5912, 6110, 'xj', (160, 280)),
    'galerie-b':        ('S', 14570, 14900, 14560, 7295, 7500, 'xj', (160, 300)),
    'tablier-rouille':  ('S', 15235, 15620, 15210, 5968, 6064, 'x', (160, 350)),
    'toit-machines':    ('S', 14572, 14890, 14560, 7222, 7316, 'x', (180, 290)),
    'toit-tole':        ('S', 7640, 7802, 7600, 5852, 5932, 'xy', (90, 134)),
}
# Seen upright: they stack only. x0, x1, y0, y1.
UPRIGHT = {
    'conduite': (8909, 8950, 3300, 3490),
    'pile-de-pont': (15527, 15617, 6290, 6560),
}
# Ground, as seen: x, y, w, h, and the joints (1 = one slab per tile, 0 = none).
GROUND = {
    'dalles-mouillees': (9960, 7700, 520, 420, 1),
    'dalles-reflets':   (8760, 8040, 680, 520, 1),
    'dalles-usees':     (17300, 6880, 560, 420, 1),
    'asphalte':         (9880, 4240, 330, 200, 0),
}
# Single pieces, as seen: the outline to keep, in half pixels from a corner.
PIECES = {
    'cheminee': (14175, 3690, [(45, 30), (70, 20), (95, 32), (97, 60), (95, 330), (112, 360), (100, 385), (60, 392), (20, 375), (20, 350), (48, 330), (50, 60)]),
    'clim-grande': (14175, 3690, [(120, 198), (255, 128), (358, 190), (352, 262), (360, 285), (355, 310), (242, 392), (222, 392), (200, 368), (124, 325)]),
    'cuve-ventilateur': (15120, 7480, [(100, 90), (130, 68), (170, 60), (215, 70), (240, 95), (240, 235), (215, 255), (170, 262), (120, 252), (97, 232)]),
    'cuve-petite': (9820, 9080, [(7, 38), (16, 24), (38, 18), (60, 24), (71, 38), (73, 130), (60, 143), (40, 147), (20, 143), (8, 132)]),
    'clim-basse': (10020, 9200, [(48, 92), (95, 60), (120, 55), (190, 90), (185, 165), (110, 200), (40, 185)]),
}
# Neon signs, straightened: side, x0, x1, xc, y0, y1 (the plate; a halo is kept around it).
SIGNS = {
    'enseigne-verticale-rouge': ('S', 16660, 16700, 16900, 4890, 5095),
    'enseigne-verticale-rose': ('E', 9662, 9702, 9200, 4632, 4850),
    'enseigne-verticale-bleue': ('S', 18056, 18088, 17600, 5958, 6108),
    'enseigne-verticale-cyan': ('E', 6802, 6824, 6740, 6100, 6243),
    'enseigne-armurerie': ('E', 5427, 5607, 5340, 5485, 5530),
    'enseigne-longue-rouge': ('S', 5122, 5262, 5340, 5468, 5516),
    'enseigne-carree-rouge': ('S', 7841, 7926, 7940, 5385, 5436),
}
# Frontal paintings: file, crop, height of one of its storeys, repeat, width bounds once reduced.
FRONT = {
    'face-beton-a': ('facades/facade-calme-32.png', (60, 200, 720, 820), 150, 'xy', (260, 440)),
    'face-beton-b': ('facades/facade-calme-31.png', (70, 90, 600, 950), 121, 'xy', (260, 460)),
    'face-beton-neons': ('facades/facade-24.png', (90, 40, 890, 930), 148, 'xy', (300, 580)),
    'face-metal-a': ('facades2/facade-72.png', (200, 415, 815, 725), 148, 'x', (240, 380)),
    'face-metal-b': ('facades2/facade-73.png', (250, 330, 840, 735), 137, 'x', (240, 420)),
    'face-boutiques-a': ('facades2/facade-72.png', (138, 730, 912, 1022), 148, 'x', (260, 560)),
    'face-boutiques-b': ('facades2/facade-73.png', (175, 740, 890, 1022), 137, 'x', (260, 540)),
    'face-devantures-a': ('devantures/devanture-51.png', (30, 20, 2030, 490), 235, 'x', (400, 940)),
    'face-devantures-b': ('devantures/devanture-55.png', (30, 20, 2030, 490), 235, 'x', (400, 940)),
}
SCREENS = {
    'ecran-visage-a': ('devantures/tour-61.png', (335, 465, 695, 790)),
    'ecran-visage-b': ('devantures/tour-62.png', (335, 310, 690, 690)),
    'ecran-visage-c': ('devantures/tour-63.png', (363, 233, 680, 915)),
}
LIVE_STOREY = 94
SLIDE = 8


def wall(C, side, x0, x1, xc, y0, y1):
    """A slanted wall with its storeys level: columns x0..x1, y as read at column xc."""
    s = K if side == 'S' else -K
    return np.stack([C[y0 + d:y1 + d, x] for x in range(x0, x1) for d in (round((x - xc) * s),)], 1)


def slant(a, side):
    """The way back: a level element as the game's camera sees it. RGBA."""
    h, w = a.shape[:2]
    d = np.round(np.arange(w) * (K if side == 'S' else -K)).astype(int); d -= d.min()
    out = np.zeros((h + d.max(), w, 4), np.uint8)
    for x in range(w):
        out[d[x]:d[x] + h, x, :3] = a[:, x, :3]
        out[d[x]:d[x] + h, x, 3] = a[:, x, 3] if a.shape[2] == 4 else 255
    return out


def cut_path(cost):
    """The cheapest top-to-bottom path through a band: one column per row."""
    h, w = cost.shape
    acc = cost.copy()
    for y in range(1, h):
        p = np.pad(acc[y - 1], 1, constant_values=np.inf)
        acc[y] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    path = [int(acc[-1].argmin())]
    for y in range(h - 2, -1, -1):
        x = path[-1]; lo = max(0, x - 1)
        path.append(lo + int(acc[y, lo:min(w, x + 2)].argmin()))
    return np.array(path[::-1])


def loop_x(a, lo, hi, periods=None, ov=OV, slide=0, stacks=False):
    """The piece of `a` that best follows itself, its left edge sewn to what came after its right edge.
    A ledge that ends up to `slide` pixels off its start is brought level, a whole pixel at a time;
    `slide` rows are lost above and below, unless the piece already stacks on itself."""
    if stacks: a = np.pad(a, ((slide, slide), (0, 0), (0, 0)), 'wrap')
    a = a.astype(np.float32); H, W = a.shape[:2]; h = H - 2 * slide
    soft = gaussian_filter(a, (1.5, 1.5, 0)); best = None
    for p in (periods or range(lo, min(hi, W - ov) + 1, 2)):
        for x in range(0, W - ov - p + 1, 4):
            left = soft[slide:slide + h:2, x:x + ov:2]
            for dy in range(-slide, slide + 1):
                c = np.abs(left - soft[slide + dy:slide + dy + h:2, x + p:x + p + ov:2]).mean() * (1 + .3 * (hi - p) / hi)
                if best is None or c < best[0]: best = (c, x, p, dy)
    c, x, p, dy = best
    # each ledge and each joint may be off by its own few pixels: one offset per row, eased between rows
    off = np.zeros(h)
    if slide:
        mode = 'wrap' if stacks else 'nearest'; r = np.arange(-slide, slide + 1)
        cost = np.stack([np.abs(soft[slide:slide + h, x:x + ov] - soft[slide + d:slide + d + h, x + p:x + p + ov]).mean((1, 2)) for d in r])
        off = r[(gaussian_filter1d(cost, 9, axis=1, mode=mode) + .15 * np.abs(r - dy)[:, None]).argmin(0)].astype(float)
        off = gaussian_filter1d(off, 6, mode=mode)
    ramp = np.arange(p + ov) / p
    rows = slide + np.arange(h)[:, None] + np.clip(np.round(off[:, None] * ramp), -slide, slide).astype(int)
    cols = a[rows, x + np.arange(p + ov)]
    out = cols[:, :p].copy(); after = cols[:, p:]
    # a slow drift of light from one end to the other would show at each repeat: spread it over the width
    drift = gaussian_filter(after - out[:, :ov], (14, 0, 0)).mean(1, keepdims=True).clip(-10, 10)
    left = out[:, :ov] + drift * .5; after = after - drift * .5
    out -= drift * (np.arange(p) / p - .5)[None, :, None]
    path = cut_path(((left - after) ** 2).sum(2) + 1)
    m = np.clip((np.arange(ov)[None] - path[:, None]) / 3 + .5, 0, 1)[..., None]
    out[:, :ov] = after * (1 - m) + out[:, :ov] * m
    return out.clip(0, 255).round().astype(np.uint8), c


def loop_y(a, lo, hi, periods=None, ov=OV):
    out, c = loop_x(a.transpose(1, 0, 2), lo, hi, periods, ov)
    return out.transpose(1, 0, 2), c


def grid(step, lo, hi):
    """Repeats that keep a joint every `step` pixels."""
    return sorted({round(step * n) for n in range(1, 40) if lo <= step * n <= hi})


def tone(a, ref):
    """Brings a frontal painting's dull parts to the live walls' colour; lit windows keep theirs."""
    a = a.astype(np.float32); lum = a.mean(2, keepdims=True)
    k = np.median(ref, 0) / np.maximum(np.median(a.reshape(-1, 3), 0), 1)
    m = np.clip((lum - 60) / 60, 0, 1)
    return (a * (k * (1 - m) + m * min(1, k.mean() * 1.35))).clip(0, 255).astype(np.uint8)


def front(path, crop, storey):
    """A frontal painting at the live scale: rain streaks thinned, height as the camera shortens it."""
    im = np.asarray(Image.open(path).convert('RGB').crop(crop))
    dry = np.stack([grey_opening(im[..., c], (1, 4)) for c in range(3)], 2)
    im = np.where(np.abs(im.astype(int) - dry).max(2, keepdims=True) < 45, dry, im)
    v = LIVE_STOREY / storey; h = v / np.cos(np.radians(35))
    assert h <= 1, 'would enlarge'
    return np.asarray(Image.fromarray(im).resize((round(im.shape[1] * h), round(im.shape[0] * v)), Image.LANCZOS))


def sprite(C, ox, oy, outline):
    outline = [(ox + x / 2, oy + y / 2) for x, y in outline]
    p = np.array(outline).round().astype(int); x0, y0 = p.min(0) - 3; x1, y1 = p.max(0) + 4
    m = Image.new('L', ((x1 - x0) * 4, (y1 - y0) * 4)); ImageDraw.Draw(m).polygon([((x - x0) * 4, (y - y0) * 4) for x, y in outline], fill=255)
    m = np.asarray(m.resize((x1 - x0, y1 - y0), Image.BOX))
    return np.dstack([C[y0:y1, x0:x1], m])


def halo(a, g):
    """Alpha of a sign: whole over its plate, fading over the g pixels of glow around."""
    h, w = a.shape[:2]; y, x = np.mgrid[:h, :w]
    e = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / g
    return np.dstack([a, (np.clip(e, 0, 1) ** 1.5 * 255).astype(np.uint8)])


def cut(out, mosaic, frontal):
    os.makedirs(out, exist_ok=True)
    C = np.asarray(Image.open(mosaic).convert('RGB')); info = {}
    def keep(n, a, **k):
        Image.fromarray(a).save(f'{out}/{n}.png'); info[n] = dict(w=a.shape[1], h=a.shape[0], **k); print(n, a.shape[1], a.shape[0], k)
    def loops(a, how, lo, hi, joints=False):
        c2 = 0; ys = 'y' in how
        if ys: a, c2 = loop_y(a, min(2 * LIVE_STOREY - 20, a.shape[0] // 2), a.shape[0] - OV)
        a, c = loop_x(a, lo, hi, grid(TILE_X, lo, hi) if joints else None, slide=SLIDE, stacks=ys)
        return a, round(float(max(c, c2)), 1)
    for n, (s, x0, x1, xc, y0, y1, how, (lo, hi)) in WALLS.items():
        m = 0 if 'y' in how else SLIDE
        a, c = loops(wall(C, s, x0, x1, xc, y0 - m, y1 + m), how, lo, hi, 'j' in how)
        keep(n, a, kind='wall', side=s, loop=how.strip('j'), seam=c)
    for n, (x0, x1, y0, y1) in UPRIGHT.items():
        a, c = loop_y(C[y0:y1, x0:x1], (y1 - y0) // 2, y1 - y0 - OV); keep(n, a, kind='upright', side='', loop='y', seam=round(float(c), 1))
    for n, (x, y, w, h, j) in GROUND.items():
        a = C[y:y + h, x:x + w]
        a, c = loop_x(a, w // 2, w - OV, grid(2 * TILE_X, w // 2, w - OV) if j else None)
        a, c2 = loop_y(a, h // 2, h - OV, grid(2 * TILE_Y, h // 2, h - OV) if j else None)
        keep(n, a, kind='ground', side='', loop='xy', seam=round(float(max(c, c2)), 1))
    for n, p in PIECES.items(): keep(n, sprite(C, *p), kind='piece', side='', loop='')
    for n, (s, x0, x1, xc, y0, y1) in SIGNS.items():
        g = 14; keep(n, halo(wall(C, s, x0 - g, x1 + g, xc, y0 - g, y1 + g), g), kind='sign', side=s, loop='')
    ref = np.concatenate([wall(C, *WALLS[n][:6]).reshape(-1, 3) for n in ('etage-allume-b', 'etage-sombre-a')])
    for n, (f, crop, storey, how, (lo, hi)) in FRONT.items():
        a, c = loops(tone(front(f'{frontal}/{f}', crop, storey), ref), how, lo, hi)
        keep(n, a, kind='front', side='F', loop=how, seam=c)
    for n, (f, crop) in SCREENS.items(): keep(n, np.asarray(Image.open(f'{frontal}/{f}').convert('RGB').crop(crop)), kind='screen', side='F', loop='')
    json.dump(info, open(f'{out}/elements.json', 'w'), indent=1)


BOARD = [
    ('Étages courants : allumés, mixtes, sombres (murs redressés à plat)', [['etage-allume-b', 'etage-mixte', 'etage-sombre-a'], ['etage-magenta', 'etage-sombre-b', 'etage-allume-a']]),
    ('Rez-de-chaussée à boutiques, avec trottoir et reflets', [['boutiques-auvent-rouge', 'boutiques-vitrines', 'boutiques-dalles'], ['boutiques-basses', 'boutiques-neons'],
        ['boutiques-armurerie', 'boutiques-grand-auvent', 'boutiques-porte-neon']]),
    ('Couronnements, toits et machines', [['couronne-large', 'couronne-cyan'], ['couronne-garde-corps', 'toit-machines'], ['cuve-petite', 'clim-grande', 'cuve-ventilateur', 'cheminee', 'clim-basse', 'conduite', 'pile-de-pont']]),
    ('Passerelles : galeries et tablier', [['galerie-a', 'galerie-b', 'tablier-rouille']]),
    ('Sols : dalles mouillées, dalles usées, asphalte', [['dalles-mouillees', 'dalles-usees', 'asphalte']]),
    ('Enseignes et écrans', [['enseigne-longue-rouge', 'enseigne-carree-rouge', 'enseigne-verticale-rouge', 'enseigne-verticale-rose', 'enseigne-verticale-bleue', 'ecran-visage-a']]),
    ('Façades vues de face, tirées des peintures jamais utilisées', [['face-beton-b', 'face-beton-neons'], ['face-metal-a', 'face-metal-b', 'face-boutiques-a'], ['face-devantures-a']]),
]


def corner(E):
    """Two walls of elements only, as the game's camera sees them: what the kit gives once laid."""
    def side(names, w, s):
        rows = [np.tile(E(n)[..., :3], (1, -(-w // E(n).shape[1]), 1))[:, :w] for n in names]
        return Image.fromarray(slant(np.concatenate(rows), s))
    S, R = side(['couronne-large', 'etage-allume-b', 'boutiques-auvent-rouge'], 1020, 'S'), side(['couronne-cyan', 'etage-sombre-b', 'boutiques-basses'], 906, 'E')
    out = Image.new('RGBA', (1926, max(S.height, R.height)), (10, 12, 15, 255))
    out.alpha_composite(S); out.alpha_composite(R, (1020, S.height - 825 - (R.height - 751)))
    for n, x, y in (('enseigne-verticale-rouge', 640, 390), ('enseigne-verticale-bleue', 1180, 565)):
        out.alpha_composite(Image.fromarray(slant(E(n), 'S' if x < 1020 else 'E')), (x, y))
    return out.crop((0, 200, 1926, 1160))


def board(src, out):
    info = json.load(open(f'{src}/elements.json')); W, G = 900, 6
    E = lambda n: np.asarray(Image.open(f'{src}/{n}.png').convert('RGBA'))
    font = lambda s: ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', s)
    parts = []
    def text(t, size, h, col): im = Image.new('RGB', (W, h), (10, 12, 15)); ImageDraw.Draw(im).text((G, h - size - 5), t, fill=col, font=font(size)); parts.append(im)
    def thrice(n):
        a = Image.fromarray(E(n)); lp = info[n]['loop']; gap = 0 if 'x' in lp else 10; ny = 2 if 'y' in lp and a.height < 230 else 1
        t = Image.new('RGBA', ((a.width + gap) * 3 - gap, a.height * ny), (26, 32, 38, 255))
        for i in range(3):
            for j in range(ny): t.alpha_composite(a, (i * (a.width + gap), j * a.height))
        return t.convert('RGB')
    text('Cité nocturne : éléments découpés dans les anciennes peintures, chacun répété 3 fois', 19, 32, (235, 235, 235))
    for title, rows in BOARD:
        text(title, 15, 27, (255, 196, 110))
        for row in rows:
            t = [thrice(n) for n in row]; h = min(178, (W - G * (len(t) + 1)) / sum(i.width / i.height for i in t))
            im = Image.new('RGB', (W, round(h) + 4), (10, 12, 15)); x = G
            G2 = (W - 2 * G - sum(round(i.width * h / i.height) for i in t)) // max(1, len(t) - 1)
            for i in t: i = i.resize((round(i.width * h / i.height), round(h)), Image.LANCZOS); im.paste(i, (x, 0)); x += i.width + G2
            parts.append(im)
    text('Essai posé : deux murs faits seulement de ces éléments, dans la vue du jeu', 15, 27, (255, 196, 110))
    c = corner(E); parts.append(c.convert('RGB').resize((W, round(c.height * W / c.width)), Image.LANCZOS))
    im = Image.new('RGB', (W, sum(p.height for p in parts))); y = 0
    for p in parts: im.paste(p, (0, y)); y += p.height
    for q in range(84, 30, -3):
        im.save(out, quality=q, optimize=True, progressive=True)
        if os.path.getsize(out) < 170_000: break
    print(im.size, q, os.path.getsize(out))


def check():
    """A loop's end must meet its start as smoothly as any two neighbours inside it."""
    r = np.random.default_rng(1); x = np.arange(400)
    a = np.repeat((120 + 60 * np.sin(x / 100 * 2 * np.pi))[None, :, None], 90, 0) + r.normal(0, 2, (90, 400, 3))
    a = a.clip(0, 255).astype(np.uint8); t, _ = loop_x(a, 90, 310)
    d = np.abs(np.diff(np.hstack([t, t]).astype(int), axis=1)).mean((0, 2))
    assert t.shape[1] % 100 in (0, 1, 2, 98, 99) and d[t.shape[1] - 1] < 1.6 * d.mean(), (t.shape, d[t.shape[1] - 1], d.mean())
    s = slant(a, 'S'); back = np.stack([s[round(i * K):round(i * K) + 90, i, :3] for i in range(400)], 1)
    assert (back == a).all()
    print('ok')


if __name__ == '__main__':
    {'cut': cut, 'board': board, 'check': check}[sys.argv[1]](*sys.argv[2:])
