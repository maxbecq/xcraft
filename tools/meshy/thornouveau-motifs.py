"""Overlays for the cape's motifs (thornouveau-cape.py --motif / --lueur). Drawn as seen from behind (x across from the
viewer's left, y down from the collar), at about real proportions, then laid into the atlas band's layout."""
import math, sys
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
WA, LA = 440, 2048  # band: across, along
H = 1024  # the drawing's height (along), about the cape's proportions
GOLD, DARK = (236, 186, 74, 255), (96, 60, 14, 255)
CYAN = (60, 240, 246, 255)
S_TOP, S_BRAID0, S_BRAID1 = 0.13, 0.905, 0.95  # where the back starts below the yoke; the band above the hem


def canvas():
    return Image.new("RGBA", (WA, H), (0, 0, 0, 0))


def save(img, name):
    img = img.resize((WA, LA), Image.LANCZOS).transpose(Image.TRANSPOSE)
    img.save(f"{out}/{name}.png")


def line(d, pts, w, col, outline=None):
    if outline: d.line(pts, fill=outline, width=w + 4, joint="curve")
    d.line(pts, fill=col, width=w, joint="curve")


def braid(d, along, x0, x1, y0, y1):
    """Two strands crossing, over and under, in the box; along 'x' (hem) or 'y' (sides)."""
    n = 220
    span = (x1 - x0) if along == "x" else (y1 - y0)
    period = 34
    for strand in (0, 1):
        pts = []
        for i in range(n + 1):
            t = i / n * span
            o = math.sin(2 * math.pi * t / period + strand * math.pi) * 0.36
            if along == "x": pts.append((x0 + t, (y0 + y1) / 2 + o * (y1 - y0)))
            else: pts.append(((x0 + x1) / 2 + o * (x1 - x0), y0 + t))
        line(d, pts, 4, GOLD, DARK)
    # the strands' rims
    if along == "x":
        d.line([(x0, y0), (x1, y0)], fill=GOLD, width=3); d.line([(x0, y1), (x1, y1)], fill=GOLD, width=3)
    else:
        d.line([(x0, y0), (x0, y1)], fill=GOLD, width=3); d.line([(x1, y0), (x1, y1)], fill=GOLD, width=3)


def m1(d):
    braid(d, "x", 0, WA, S_BRAID0 * H, S_BRAID1 * H)
    for x0, x1 in ((6, 26), (WA - 26, WA - 6)): braid(d, "y", x0, x1, S_TOP * H, S_BRAID0 * H - 2)


def mjollnir(d, cx, cy, k=1.0):
    # a broad, flared head on a short wrapped haft with a round pommel: reads as a hammer, not a "T" (vigie, 10/12)
    hw, hh, sw, sl, pr = 128 * k, 48 * k, 13 * k, 58 * k, 19 * k
    def head(g):
        fl, mid = hh + g, hh * 0.86 + g
        return [(cx - hw - g, cy - fl), (cx - hw * 0.55, cy - mid), (cx + hw * 0.55, cy - mid), (cx + hw + g, cy - fl),
                (cx + hw + g, cy + fl), (cx + hw * 0.55, cy + mid), (cx - hw * 0.55, cy + mid), (cx - hw - g, cy + fl)]
    py = cy + hh * 0.86 + sl + pr
    for g, col in ((5, DARK), (0, GOLD)):
        d.polygon(head(g), fill=col)
        d.rectangle([cx - sw - g, cy + hh * 0.7, cx + sw + g, py - pr * 0.6], fill=col)
        d.ellipse([cx - pr - g, py - pr - g, cx + pr + g, py + pr + g], fill=col)
    # the head's knotwork: a dark band, two studs, the faces' rims; the haft's wraps
    d.line([(cx - hw * 0.5, cy), (cx + hw * 0.5, cy)], fill=DARK, width=int(4 * k))
    for sx in (-1, 1):
        d.ellipse([cx + sx * hw * 0.32 - 7 * k, cy - 7 * k, cx + sx * hw * 0.32 + 7 * k, cy + 7 * k], fill=DARK)
        d.line([(cx + sx * (hw - 9 * k), cy - hh + 6 * k), (cx + sx * (hw - 9 * k), cy + hh - 6 * k)], fill=DARK, width=int(3 * k))
    for i in range(5):
        y = cy + hh * 0.86 + 10 * k + i * (sl - 14 * k) / 4
        d.line([(cx - sw, y), (cx + sw, y + 5 * k)], fill=DARK, width=int(3 * k))
    d.ellipse([cx - pr * 0.4, py - pr * 0.4, cx + pr * 0.4, py + pr * 0.4], fill=DARK)


def m2(d, stretch=1.5):
    # the band's UVs squash the drawing's height on the cape: drawn taller so it reads at its true shape there
    tmp = canvas(); mjollnir(ImageDraw.Draw(tmp), WA / 2, H / 2, k=0.9)
    tmp = tmp.resize((WA, int(H * stretch)), Image.LANCZOS)
    top = int(0.31 * H - H * stretch / 2)
    d._image.alpha_composite(tmp.crop((0, max(0, -top), WA, max(0, -top) + H - max(0, top))), (0, max(0, top)))


# Elder Futhark, as strokes in a 0..1 box (x across, y down)
RUNES = [
    [((0, 0), (0, 1)), ((0, 0.15), (0.7, 0)), ((0, 0.42), (0.7, 0.27))],  # fehu
    [((0, 0), (0, 1)), ((0, 0), (0.7, 0.3)), ((0.7, 0.3), (0.7, 1))],  # uruz
    [((0, 0), (0, 1)), ((0, 0.25), (0.6, 0.5)), ((0.6, 0.5), (0, 0.75))],  # thurisaz
    [((0, 0), (0, 1)), ((0, 0.15), (0.6, 0.4)), ((0, 0.4), (0.6, 0.65))],  # ansuz
    [((0, 0), (0, 1)), ((0, 0), (0.6, 0.25)), ((0.6, 0.25), (0, 0.5)), ((0, 0.5), (0.6, 1))],  # raido
    [((0.6, 0), (0, 0.5)), ((0, 0.5), (0.6, 1))],  # kaunan
    [((0, 0), (0.7, 1)), ((0.7, 0), (0, 1))],  # gebo
    [((0, 0), (0, 1)), ((0.7, 0), (0.7, 1)), ((0, 0.3), (0.7, 0.6))],  # hagalaz
    [((0.35, 0), (0.35, 1)), ((0, 0.3), (0.7, 0.55))],  # naudiz
    [((0.35, 0), (0.35, 1))],  # isaz
    [((0.35, 0), (0.35, 1)), ((0.35, 0), (0, 0.3)), ((0.35, 0), (0.7, 0.3))],  # tiwaz
    [((0, 0), (0, 1)), ((0, 0), (0.6, 0.25)), ((0.6, 0.25), (0, 0.5)), ((0, 0.5), (0.6, 0.75)), ((0.6, 0.75), (0, 1))],  # berkanan
    [((0, 0), (0, 1)), ((0.7, 0), (0.7, 1)), ((0, 0), (0.35, 0.35)), ((0.35, 0.35), (0.7, 0))],  # ehwaz
    [((0, 0), (0, 1)), ((0, 0), (0.6, 0.35))],  # laguz
    [((0.35, 0), (0.7, 0.35)), ((0.7, 0.35), (0, 1)), ((0.35, 0), (0, 0.35)), ((0, 0.35), (0.7, 1))],  # othala
    [((0, 0), (0, 1)), ((0.7, 0), (0.7, 1)), ((0, 0), (0.7, 1)), ((0.7, 0), (0, 1))],  # dagaz
]


def runes(d, y0, y1, w=4):
    h = y1 - y0 - 8; cw = h * 0.7; gap = h * 0.55
    x = 10; i = 0
    while x + cw < WA - 6:
        for (a, b) in RUNES[i % len(RUNES)]:
            p = [(x + a[0] * cw, y0 + 4 + a[1] * h), (x + b[0] * cw, y0 + 4 + b[1] * h)]
            d.line(p, fill=DARK, width=w + 3);
        for (a, b) in RUNES[i % len(RUNES)]:
            p = [(x + a[0] * cw, y0 + 4 + a[1] * h), (x + b[0] * cw, y0 + 4 + b[1] * h)]
            d.line(p, fill=GOLD, width=w)
        x += cw + gap; i += 1
    d.line([(0, y0), (WA, y0)], fill=GOLD, width=3); d.line([(0, y1), (WA, y1)], fill=GOLD, width=3)


def m3(d):
    runes(d, S_BRAID0 * H - 6, S_BRAID1 * H)


def bolt(d, x, y, length, seed, col, w):
    import random
    rnd = random.Random(seed)
    pts = [(x, y)]
    while pts[-1][1] < y + length:
        px, py = pts[-1]
        pts.append((px + rnd.uniform(-38, 38), py + rnd.uniform(28, 60)))
    d.line(pts, fill=col, width=w, joint="curve")
    for k in range(2, len(pts) - 2, 3):  # forks
        px, py = pts[k]
        d.line([(px, py), (px + rnd.choice((-1, 1)) * rnd.uniform(25, 45), py + rnd.uniform(30, 55))], fill=col, width=max(2, w - 3))


def m4(d):
    dark = (4, 10, 60, 235)
    for i, x in enumerate((110, 230, 340)):
        bolt(d, x, S_TOP * H + 20 + 40 * (i % 2), 0.72 * H, 11 + i, dark, 11)


def m6(d):
    # Brundir-like: thin cyan lines running down inside each side, joining in a chevron above the hem, a lozenge high
    y0, y1 = S_TOP * H + 10, S_BRAID0 * H - 10
    for x in (36, WA - 36):
        d.line([(x, y0), (x, y1 - 50)], fill=CYAN, width=3)
    d.line([(36, y1 - 50), (WA / 2, y1), (WA - 36, y1 - 50)], fill=CYAN, width=3)
    cx, cy = WA / 2, 0.3 * H
    d.polygon([(cx, cy - 50), (cx + 34, cy), (cx, cy + 50), (cx - 34, cy)], outline=CYAN, width=3)
    d.line([(cx, cy + 50), (cx, y1 - 10)], fill=CYAN, width=2)


def build(name, *fs, glow=None):
    img = canvas(); d = ImageDraw.Draw(img)
    for f in fs: f(d)
    save(img, name)
    if glow:
        g = canvas(); gd = ImageDraw.Draw(g)
        glow(gd)
        g = Image.alpha_composite(g.filter(ImageFilter.GaussianBlur(6)), g)
        save(g, name + "-lueur")


build("M1", m1)
build("M2", m2)
build("M3", m3)
build("M4", m4)
build("M6", m6, glow=m6)
build("M12", m1, m2)
print("ok")
