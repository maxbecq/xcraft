"""The Artefacterie's basalt taken from its own drawing (board A0, 4-rocher.png): faces and tops of its columns are cut
out, set straight, freed of light and fire (divided by their own blur), then carried on into two sheets by quilting, each
block one of the drawing's own, seamed where it differs least. Faces 2.4 x 4.4 tiles, tops 1.4 x 1.4, DENSE texels a tile.

  blender -b --factory-startup -P tools/blender/dieux/artefacterie_matiere.py -- <4-rocher.png> <out dir>
Writes <out dir>/basalte-faces.png and basalte-sommets.png: grey 0.5 = the stone's mean shade.
"""
import os
import sys

import bpy
import numpy as np

SRC, OUT = [os.path.abspath(a) for a in sys.argv[sys.argv.index('--') + 1:][:2]]
DENSE, FINER = 600, 1.5  # laid 1.5 times finer than drawn: a render softens it, and coarsens it, a second time
rng = np.random.default_rng(539)
# corners in the drawing: top left, top right, bottom right, bottom left
FACES = [[(744, 340), (767, 327), (779, 528), (753, 545)], [(676, 318), (705, 322), (711, 385), (680, 388)], [(648, 472), (676, 457), (680, 530), (650, 540)],
         [(577, 90), (606, 76), (609, 160), (581, 158)], [(365, 349), (394, 337), (398, 416), (368, 413)], [(494, 184), (526, 190), (533, 310), (500, 310)]]
TOPS = [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)] for x0, y0, x1, y1 in
        ((335, 309, 386, 334), (470, 50, 524, 70), (558, 59, 600, 76), (352, 430, 404, 455), (292, 499, 342, 522), (364, 500, 414, 519), (714, 291, 757, 321), (600, 327, 638, 343), (642, 255, 694, 279))]


def load(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    return (a.reshape(h, w, 4)[::-1, :, :3].astype(float)) ** 2.2


def save(a, name):
    h, w = a.shape[:2]
    im = bpy.data.images.new(name, w, h)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(a[::-1], 0, 1)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw, im.file_format = f'{OUT}/{name}.png', 'PNG'
    im.save()


def cubic(im, x, y):
    """Mitchell-Netravali sampling."""
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    k = lambda t: np.stack([w(1 + t), w(t), w(1 - t), w(2 - t)])
    w = lambda d: np.where(d < 1, 7 * d ** 3 - 12 * d * d + 16 / 3, -7 / 3 * d ** 3 + 12 * d * d - 20 * d + 32 / 3) / 6
    kx, ky, out = k(x - ix), k(y - iy), 0
    for j in range(4):
        for i in range(4):
            out = out + im[np.clip(iy + j - 1, 0, im.shape[0] - 1), np.clip(ix + i - 1, 0, im.shape[1] - 1)] * (kx[i] * ky[j])[..., None]
    return out


def blur(a, s):
    r = int(3 * s)
    k = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='reflect' if a.shape[ax] > r else 'symmetric')
        a = np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), ax, p)
    return a


def straight(im, quad, wide, tall):
    """A corner to corner bilinear patch of the drawing, then its light taken out: only the stone's own marks stay."""
    w, h = int(wide * DENSE / FINER), int(tall * DENSE / FINER)
    s, t = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    a, b, c, d = (np.array(p, float) for p in quad)
    at = lambda i: (a[i] * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t
    p = np.maximum(cubic(im, at(0), at(1)), 1e-3)
    p = np.log(p)
    lit = np.stack([blur(p[..., i], .07 * DENSE / FINER) for i in range(3)], -1)
    d = p - lit
    d = d + .9 * (d - np.stack([blur(d[..., i], 1.6) for i in range(3)], -1))  # what the enlarging softened
    grey = d.mean(-1, keepdims=True)
    d = grey + (d - grey) * .5
    d = np.where(d < 0, d * .7, d)  # pale specks on an even ground, not the reverse
    print('MORCEAU', quad[0], 'taille', w, h, 'contraste', round(float(d.std()), 3), 'teinte', [round(float(v) ** (1 / 2.2) * 255) for v in np.exp(lit.mean((0, 1)))])
    return d * np.clip(CONTRAST / d.std(), .7, 1.5)


def quilt(patches, wide, tall, B=.077, O=.022):
    B, O = int(B * DENSE), int(O * DENSE)
    S = B - O
    H, W = int(tall * DENSE), int(wide * DENSE)
    ny, nx = H // S + 1, W // S + 1
    out = np.zeros((ny * S + O, nx * S + O, 3))
    places = [(k, y, x) for k, p in enumerate(patches) for y in range(0, p.shape[0] - B + 1, 3) for x in range(0, p.shape[1] - B + 1, 3)]
    blocks = np.stack([patches[k][y:y + B, x:x + B] for k, y, x in places]).astype(np.float32)
    blocks = np.concatenate([blocks, blocks[:, :, ::-1]])  # and mirrored
    used = np.zeros(len(blocks))
    for j in range(ny):
        for i in range(nx):
            y, x = j * S, i * S
            had = out[y:y + B, x:x + B]
            pick = rng.choice(len(blocks), min(len(blocks), 500), replace=False)
            e = np.zeros(len(pick))
            if i:
                e += ((blocks[pick][:, :, :O] - had[:, :O]) ** 2).mean((1, 2, 3))
            if j:
                e += ((blocks[pick][:, :O] - had[:O]) ** 2).mean((1, 2, 3))
            e = e + used[pick] * CONTRAST ** 2 * .25
            n = pick[np.argmin(e)]
            used[max(0, n - 8):n + 9] += 1
            new, m = blocks[n], np.ones((B, B))
            if i:
                m = np.minimum(m, cut(((new[:, :O] - had[:, :O]) ** 2).sum(-1), B))
            if j:
                m = np.minimum(m, cut(((new[:O] - had[:O]) ** 2).sum(-1).T, B).T)
            out[y:y + B, x:x + B] = had * (1 - m[..., None]) + new * m[..., None]
    return out[:H, :W]


def cut(e, B):
    """The cheapest seam down an overlap (B rows, O columns): 0 left of it, 1 right, a texel's blend between."""
    c = e.copy()
    for r in range(1, len(c)):
        p = np.pad(c[r - 1], 1, constant_values=1e9)
        c[r] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    k, m = int(np.argmin(c[-1])), np.ones((len(c), B))
    for r in range(len(c) - 1, -1, -1):
        if r < len(c) - 1:
            lo = max(0, k - 1)
            k = lo + int(np.argmin(c[r, lo:k + 2]))
        m[r] = np.clip((np.arange(B) - k) / 2 + .5, 0, 1)
    return m


CONTRAST = .36
im = load(SRC)
# a face is .163 tiles wide; down it the drawing (seen 40 degrees from above) holds about 200 px a tile, over a top about 263 x 169
faces = [straight(im, q, .15, (abs(q[3][1] - q[0][1]) + abs(q[2][1] - q[1][1])) / 2 / 200) for q in FACES]
tops = [straight(im, q, (q[1][0] - q[0][0]) / 263, (q[2][1] - q[1][1]) / 169) for q in TOPS]
for name, p, w, h in (('basalte-faces', faces, 2.4, 4.4), ('basalte-sommets', tops, 1.4, 1.4)):
    q = quilt(p, w, h)
    # enlarged, the drawing's specks run together into little worms: break the pale ones back into uneven points
    chop = blur(rng.normal(size=q.shape[:2]), 1.0)
    q = np.where(q > 0, q * np.clip(1 + 1.1 * chop / chop.std(), 0, 2.6)[..., None], q)
    save((.5 * np.exp(q - q.mean())), name)
