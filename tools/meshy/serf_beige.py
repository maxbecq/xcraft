"""The Serf's clothes from brown to beige (the user, 29/11): cloak, tunic and hood repainted in a linen or unbleached
canvas beige, their shading and folds kept; skin, metal, boots, straps and the team colour zone untouched. The rest is
then lightened a little (lighten.py: the beige already lifts the figure a lot).

The clothes are found by where they are and what colour they are: atlas pixels painted by the triangles of the body's
bones (trunk, shoulders and upper arms, hips, legs, head: uvbones.mjs) and brown (hue 12-50°, saturation over 0.25,
value 0.06-0.45). Hands, forearms, feet stay out (gloves, boots), and so does whatever is lighter or not brown. Skin is
kept exactly as it was (the user, 29/11: the light beige had whitened the face): the face's place on the atlas (the
front of the head and neck) is left whole, skin, beard and brows.
The cloth keeps nothing of the original's values (its luminance carried stains, left after four passes: the user,
29/11): plain beige shaded by the geometry's ambient occlusion baked in the atlas (bake_ao.py), with a faint canvas
grain. The gutters between the UV islands are then filled with the islands' edge
colours (else the mipmaps blend the islands' edges with the black gutters: dark seams far off).

Usage: python3 tools/meshy/serf_beige.py SRC(.glb|.png) UV.json DST --ao AO.png --beige 210,196,164 --rest-gain 0.15 [--gamma G]
AO.png: blender -b --factory-startup -P tools/meshy/bake_ao.py -- UV.json 512 AO.png.
UV.json: node tools/meshy/uvbones.mjs public/models/serf-meshy.glb UV.json. Needs numpy and Pillow.
"""
import argparse, json, os, sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lighten import lighten, read_glb_image, team_zone, write_glb_image  # noqa: E402

# The upper arms too: their brown shoulder pieces are the cloak's (the user, 29/11); their sleeves are the team's blue.
CLOTHED = {'Head', 'neck', 'Spine', 'Spine01', 'Spine02', 'Hips', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'}


def islands(uv_json, size):
    """Per atlas pixel: 1 where an island of the clothed bones paints it, 2 where another island does, 0 in the gutters.
    A UV island (triangles joined by their vertices) goes by the bone of most of its triangles: by triangle, the hood's
    edge went to the arm's bone and stayed brown in spikes."""
    lab = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(lab)
    face = Image.new('L', (size, size), 0)  # 1: round the face, 2: the face itself
    df = ImageDraw.Draw(face)
    isl = Image.new('I', (size, size), 0)  # each UV island's number, for the pieces repainted apart (pieces)
    di = ImageDraw.Draw(isl)
    where = {}
    for part in json.load(open(uv_json)):
        uv, idx, bone = part['uv'], part['idx'], part['bone']
        tris = [idx[t:t + 3] for t in range(0, len(idx), 3)]
        root = list(range(len(uv)))

        def find(i):
            while root[i] != i:
                root[i] = root[root[i]]
                i = root[i]
            return i

        for a, b, c in tris:
            root[find(b)] = find(a)
            root[find(c)] = find(a)
        votes = {}
        for tri in tris:
            bones = [bone[i] for i in tri]
            main = max(set(bones), key=bones.count)
            v = votes.setdefault(find(tri[0]), [0, 0])
            v[0 if main in CLOTHED else 1] += 1
        pos = part['pos']
        number = {}
        for tri in tris:
            v = votes[find(tri[0])]
            pts = [(uv[i][0] * size, uv[i][1] * size) for i in tri]
            d.polygon(pts, fill=1 if v[0] >= v[1] else 2)
            n = number.setdefault(find(tri[0]), len(where) + len(number) + 1)
            di.polygon(pts, fill=n)
            where.setdefault(n, []).extend(pos[i] for i in tri)
            # The face: the front of the head (the model faces +Z, its head 0.66-1.0 high).
            x, y, z = (sum(pos[i][k] for i in tri) / 3 for k in range(3))
            if z > 0.04 and abs(x) < 0.12 and 0.68 < y < 0.92 and any(bone[i] in ('Head', 'neck') for i in tri):
                df.polygon(pts, fill=2 if z > 0.08 and abs(x) < 0.085 and 0.70 < y < 0.88 else 1)
    return np.array(lab), np.array(face), np.array(isl), {n: np.mean(p, axis=0) for n, p in where.items()}


def surface(uv_json, size):
    """Per atlas pixel: the model's point it paints (bind pose, interpolated in its triangle) and that triangle's normal;
    NaN in the gutters."""
    pos = np.full((size, size, 3), np.nan)
    nrm = np.full((size, size, 3), np.nan)
    for part in json.load(open(uv_json)):
        uv = np.array(part['uv']) * size - 0.5
        p3 = np.array(part['pos'])
        for tri in np.array(part['idx']).reshape(-1, 3):
            (ax, ay), (bx, by), (cx, cy) = uv[tri]
            x0, x1 = max(0, int(np.floor(min(ax, bx, cx)))), min(size - 1, int(np.ceil(max(ax, bx, cx))))
            y0, y1 = max(0, int(np.floor(min(ay, by, cy)))), min(size - 1, int(np.ceil(max(ay, by, cy))))
            d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(d) < 1e-9 or x1 < x0 or y1 < y0:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
            l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
            l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
            l3 = 1 - l1 - l2
            inside = (l1 >= -0.02) & (l2 >= -0.02) & (l3 >= -0.02)
            a, b, c = p3[tri]
            n = np.cross(b - a, c - a)
            n = n / (np.linalg.norm(n) + 1e-12)
            pt = l1[..., None] * a + l2[..., None] * b + l3[..., None] * c
            sub = pos[y0:y1 + 1, x0:x1 + 1]
            sub[inside] = pt[inside]
            nsub = nrm[y0:y1 + 1, x0:x1 + 1]
            nsub[inside] = n
    return pos, nrm


# The plastron (the user, 29/11: a small chest piece in the team's colour, in place of the team rim): a panel on the
# chest, front and back (a tabard: the Serf turns), in the model's frame (it faces +Z; head 0.66-1.0 high).
PLASTRON = {'x': 0.12, 'y': (0.26, 0.54), 'corner': 0.035, 'border': 0.018}


def plastron(pos, nrm):
    """Its pixels (the inside in the team's colour, the border a beige edge): chest surfaces facing front or back."""
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    facing = np.abs(np.nan_to_num(nrm[..., 2])) > 0.35
    p = PLASTRON
    cy = (p['y'][0] + p['y'][1]) / 2
    hx, hy, r = p['x'], (p['y'][1] - p['y'][0]) / 2, p['corner']
    # Signed distance to a rounded rectangle in x-y (negative inside).
    qx, qy = np.abs(np.nan_to_num(x, nan=9)) - (hx - r), np.abs(np.nan_to_num(y, nan=9) - cy) - (hy - r)
    dist = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    on = facing & (dist < 0) & (np.abs(np.nan_to_num(z)) > 0.08)
    return on & (dist < -p['border']), on & (dist >= -p['border'])


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def skin_of(img, face):
    """What stays exactly as it was: the face, skin, beard and brows, in its place (the front of the head and neck,
    `face`): the face itself whole, and round it all but the hood's edge, told by its colour (the cloth's dark brown, greener than lit skin: g/r from 0.68,
    value under 0.35, hue from 22°; kept brown, it left stains under the chin); softened over 2 px at its edge. Not by colour elsewhere: the cloth's red-brown stains
    passed for skin and stayed brown in spots. The hands and forearms are other bones' islands, never repainted."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    hsv = np.asarray(img.convert('HSV'), dtype=np.float64) / 255
    gr = rgb[..., 1] / np.maximum(rgb[..., 0], 1e-3)
    cloth = smooth(gr, 0.66, 0.70) * (1 - smooth(hsv[..., 2], 0.32, 0.38)) * smooth(hsv[..., 0] * 360, 20, 24)
    # Skin round the face: orange and lit enough (the dark there is the hood's inside: kept, it left dark spots).
    lit = smooth(hsv[..., 2], 0.2, 0.26) * smooth(hsv[..., 1], 0.3, 0.38) * (1 - smooth(hsv[..., 0] * 360, 30, 36))
    # The face itself whole (its dark beard is the cloth's very colour); round it, its skin only, and only joined to the
    # face (alone, the ring's skin-coloured specks on the hood stayed dark: the user, 29/11).
    core = face == 2
    face = reconstruct(erode(core, 2), core | ((face == 1) & (cloth < 0.5) & (lit > 0.5)))
    f = face.astype(np.float64)
    for _ in range(2):
        f = (f + np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1)) / 5
    return np.maximum(face, f)


# Pieces on the cloth that are not cloth, repainted apart (the user, 29/11), found by where their UV islands are on the
# model (its front, +Z): the coiled rope on the right thigh, the tool hung on the left one.
ROPE = ((-0.09, -0.04, 0.2), 0.1)
TOOL = ((0.16, 0.15, 0.18), 0.09)
# The lock of hair out of the hood on the forehead: kept as it was, like the face (the user, 29/11).
LOCK = ((0.0, 0.93, 0.11), 0.03)


def pieces(img, isl, where, size):
    """The rope's islands (dark: navy, green-black; the team mask turned them blue in spots), the tool's (grey) and the
    lock of hair's."""
    hsv = np.asarray(img.convert('HSV'), dtype=np.float64) / 255
    s, v = hsv[..., 1], hsv[..., 2]
    rope = np.zeros(isl.shape, bool)
    tool = np.zeros(isl.shape, bool)
    lock = np.zeros(isl.shape, bool)
    for n, p in where.items():
        m = isl == n
        if not m.any():
            continue
        if np.linalg.norm(p - LOCK[0]) < LOCK[1]:
            lock |= m
        elif np.linalg.norm(p - ROPE[0]) < ROPE[1] and m.sum() < 700 * (size / 512) ** 2 and np.median(v[m]) < 0.17:
            rope |= m
        elif np.linalg.norm(p - TOOL[0]) < TOOL[1] and np.median(s[m]) < 0.12:
            tool |= m
    return rope, tool, lock


def reconstruct(seed, mask):
    """The parts of `mask` joined to `seed` (a geodesic dilation, 1 px a step, until it stops growing)."""
    out = seed & mask
    while True:
        grown = dilate(out, 1) & mask
        if (grown == out).all():
            return out
        out = grown


def clothes(img, lab, face, isl, rope, tool, lock):
    """The clothes' weight per pixel, 0 to 1. On the clothed islands everything is cloth (the dark seams, pores, stains
    and the hood's dark inside were left in spots by a colour test: the user, 29/11) but the face, lit grey metal, the
    rope and the tool, and the team's colour where it is most of its island (the sleeves; elsewhere its specks are cloth).
    `core`: the pixels of the cloth's own brown, the shading's source."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    hsv = np.asarray(img.convert('HSV'), dtype=np.float64) / 255
    h, s, v = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    team = team_zone(rgb)[0] > 0
    brown = smooth(h, 8, 14) * (1 - smooth(h, 46, 54)) * smooth(s, 0.18, 0.28) * smooth(v, 0.07, 0.11) * (1 - smooth(v, 0.42, 0.5))
    # The sleeves' islands (a fifth of them in the team's colour or more): only their brown goes beige (the shoulder
    # pieces), their blue and its navy shading stay (else beige patches came into the sleeves).
    # The sleeves' blue: the team's and its navy shading (a blue hue), with a pixel round it; their brown, black or
    # grey-violet specks are cloth (left dark, they spotted the shoulders).
    blue = team | ((h > 190) & (h < 260) & (s > 0.2))
    sleeves = np.zeros(team.shape, bool)
    for n in np.unique(isl[team]):
        m = isl == n
        if n and team[m].mean() > 0.2:
            sleeves |= m & (dilate(blue & m, 1) | erode(dilate(blue & m, 3), 3)) & ~(erode(dilate((brown > 0.5) & m, 2), 2) & ~team)
    skin = skin_of(img, face)
    metal = (s < 0.12) & (v > 0.3)
    # The cyan of the flask and the vials: never cloth (one went beige), nor sleeve (repainted in the team's navy, the
    # flask turned red).
    cyan = dilate((h > 160) & (h < 205) & (s > 0.35) & (v > 0.3), 2)
    sleeves &= ~cyan
    keep = sleeves | metal | rope | tool | lock | cyan
    # What else stays off the cloth on its islands, in specks under 5 px across, is cloth too.
    rest = (lab == 1) & (sleeves | metal)
    keep &= ~(rest & ~reconstruct(erode(rest, 2), rest))
    w = 1.0 * ((lab == 1) & ~keep)
    core = (brown > 0.5) & (w > 0) & (skin < 0.5)
    # The islands' outer edge texels, which the UV raster misses by half a pixel, darkened by the original's
    # antialiasing: beside the cloth, cloth too (kept dark, they drew seams across the beige).
    edge = (lab == 0) & dilate(w > 0, 2) & ~dilate(lab == 2, 1) & ~dilate(rope | tool | lock, 1)
    w = np.maximum(w, 1.0 * edge)
    w = w * (1 - smooth(skin, 0.15, 0.4))
    return w, core, sleeves


def bilateral(lum, mask, r=3, sigma_s=2.0, sigma_r=0.06):
    """The luminance smoothed within the cloth (mask), its creases kept: the weights fall with distance and with the
    difference in luminance."""
    acc = np.zeros_like(lum)
    norm = np.zeros_like(lum)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            sh = np.roll(np.roll(lum, dy, 0), dx, 1)
            ok = np.roll(np.roll(mask, dy, 0), dx, 1)
            wgt = np.exp(-(dy * dy + dx * dx) / (2 * sigma_s ** 2)) * np.exp(-((sh - lum) ** 2) / (2 * sigma_r ** 2)) * ok
            acc += sh * wgt
            norm += wgt
    return np.where(norm > 0, acc / np.maximum(norm, 1e-9), lum)


def spread(lum, mask, r):
    """Each pixel off the mask takes the mean luminance of the mask's pixels within r (the edges' shading)."""
    acc = np.zeros_like(lum)
    cnt = np.zeros_like(lum)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            ok = np.roll(np.roll(mask, dy, 0), dx, 1)
            acc += np.roll(np.roll(lum, dy, 0), dx, 1) * ok
            cnt += ok
    return np.where(mask | (cnt == 0), lum, acc / np.maximum(cnt, 1))


def dilate(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dy * dy + dx * dx <= r * r:
                out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def erode(m, r):
    return ~dilate(~m, r)


def repaint(img, weight, ao, beige):
    """Plain beige, nothing of the original's values kept (its luminance carried the stains: the user, 29/11, fourth
    pass): the shading is the geometry's ambient occlusion (bake_ao.py), smoothed over 2 px and held within 0.72-1.04
    (folds and the hood's inside darker, never black), with a faint even canvas grain."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    size = img.size[0]
    scale = size / 512
    a = np.asarray(ao.convert('L').resize((size, size), Image.BILINEAR), dtype=np.float64) / 255
    k = max(1, round(2 * scale))
    for _ in range(2):  # a small box blur, twice: the bake's sampling noise and its facets softened
        a = sum(np.roll(np.roll(a, dy, 0), dx, 1) for dy in range(-k, k + 1) for dx in range(-k, k + 1)) / (2 * k + 1) ** 2
    shade = 0.72 + 0.32 * smooth(a, 0.15, 0.95)
    # Canvas: a fine weave (period 2.5 px of the 512 atlas) and a little noise, fixed by its seed.
    y, x = np.mgrid[0:size, 0:size] / scale
    weave = np.sin(x * 2 * np.pi / 2.5) * np.sin(y * 2 * np.pi / 2.5)
    noise = np.random.default_rng(7).normal(0, 1, (512, 512))
    noise = np.asarray(Image.fromarray(((noise + 4) * 32).clip(0, 255).astype(np.uint8)).resize((size, size), Image.BILINEAR), dtype=np.float64) / 32 - 4
    grain = 1 + 0.018 * weave + 0.012 * noise
    out = np.clip(np.array(beige) / 255 * (shade * grain)[..., None], 0, 1)
    return Image.fromarray(np.round((rgb * (1 - weight[..., None]) + out * weight[..., None]) * 255).astype(np.uint8))


def solid(img, mask, colour, power, lo, hi, scale):
    """A piece in one colour with its own shading, smoothed (its luminance against its median, to `power`, held within
    lo-hi): the rope in hemp, the tool in steel."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    if not mask.any():
        return img
    lum = bilateral(rgb @ [0.299, 0.587, 0.114], mask, r=2 * scale, sigma_s=1.5 * scale, sigma_r=0.1)
    shade = np.clip((np.maximum(lum, 1e-4) / np.median(lum[mask])) ** power, lo, hi)
    out = np.where(mask[..., None], np.clip(np.array(colour) / 255 * shade[..., None], 0, 1), rgb)
    return Image.fromarray(np.round(out * 255).astype(np.uint8))


def team_fix(img, keep):
    """The kept colours against teamSkin's mask (render/models.ts): every blue (hue 195-265°) taken in whole, at its own
    luminance (the sleeves' navy shading half in it came out as blue streaks on a red team); the cyan held out of it
    (the flask turned red at its edges). `keep`: left as it was (the face)."""
    rgb = np.asarray(img, dtype=np.float64) / 255
    hsv = np.asarray(img.convert('HSV'), dtype=np.float64) / 255
    h, s, v = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    mask = team_zone(rgb)[0]
    lum = rgb @ [0.299, 0.587, 0.114]
    # Greyer blues too (s from 0.08) round the team's own areas: the sleeves' pale highlights stayed grey-blue there.
    near = dilate(mask > 0.5, 3)
    blue = (h > 195) & (h < 265) & ((s > 0.2) | ((s > 0.08) & near)) & (v > 0.06) & (mask < 0.99) & ~keep
    # A navy of the same luminance, well inside the mask: b - max(1.5 r, g) = 1.62 L.
    rgb[blue] = np.clip(lum[blue][:, None] * np.array([0.45, 0.97, 2.59]), 0, 1)
    cyan = (h > 165) & (h <= 200) & (s > 0.35) & (v > 0.35) & (mask > 0) & ~keep
    rgb[cyan, 2] = np.minimum(rgb[cyan, 2], rgb[cyan, 1] + 0.02)
    return Image.fromarray(np.round(rgb * 255).astype(np.uint8))


def seam_fix(img, w, keep):
    """The kept texels touching the cloth that are dark (a leather piece, a hand's edge packed against a cloth island in
    the atlas) take the cloth's colour, 2 px deep: sampled across the seam, they dotted the beige (the user, 29/11)."""
    rgb = np.asarray(img, dtype=np.float64)
    cloth = w > 0.5
    lum = rgb @ [0.299, 0.587, 0.114] / 255
    for _ in range(2):  # 2 px deep: the mipmaps sample that far across (a hand's edge still dotted the hood)
        ring = dilate(cloth, 1) & ~cloth & (lum < 0.35) & ~keep
        acc = np.zeros_like(rgb)
        cnt = np.zeros(cloth.shape)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            ok = np.roll(np.roll(cloth, dy, 0), dx, 1)
            acc += np.roll(np.roll(rgb, dy, 0), dx, 1) * ok[..., None]
            cnt += ok
        rgb[ring] = acc[ring] / np.maximum(cnt[ring], 1)[:, None]
        cloth = cloth | ring
    return Image.fromarray(np.round(rgb).astype(np.uint8))


def fill_gutters(img, lab, steps, src):
    """Each gutter pixel takes the mean of its painted neighbours, ring by ring outward from the islands."""
    rgb = np.asarray(img, dtype=np.float64)
    # Kept: the islands, and their edge texels that carry colour (skin's edges); the black and the dark ones (the
    # original's antialiasing into the black gutters) are filled, else they drew dark seams round the beige.
    done = (lab > 0) | (np.asarray(src.convert('RGB'), dtype=np.float64) @ [0.299, 0.587, 0.114] > 50)
    for _ in range(steps):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(done.shape)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            sh = np.roll(np.roll(done, dy, 0), dx, 1)
            acc += np.roll(np.roll(rgb, dy, 0), dx, 1) * np.roll(np.roll(done, dy, 0), dx, 1)[..., None]
            cnt += sh
        grow = ~done & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        done = done | grow
    return Image.fromarray(np.round(rgb).astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('uv')
    ap.add_argument('dst')
    ap.add_argument('--beige', default='196,174,136')
    ap.add_argument('--rest-gain', type=float, default=0.25)
    ap.add_argument('--gamma', type=float, help="the rest's gamma, found before (the 2K HD source gets the 512 one's)")
    ap.add_argument('--quality', type=int, default=80)
    ap.add_argument('--ao', required=True, help='the ambient occlusion baked in the atlas (tools/meshy/bake_ao.py)')
    ap.add_argument('--mask', help='also write the clothes mask over the atlas here, to check it')
    a = ap.parse_args()
    img = read_glb_image(a.src)[0] if a.src.endswith('.glb') else Image.open(a.src)
    img = img.convert('RGB')
    size = img.size[0]
    lab, face, isl, where = islands(a.uv, size)
    rope, tool, lock = pieces(img, isl, where, size)
    # The hair on the forehead under the hood (the user, 29/11: a lock of it went beige, white under the hood's
    # edge), there only (elsewhere that colour is the hood's stains).
    pos, nrm = surface(a.uv, size)
    px, py, pz = (np.nan_to_num(pos[..., i], nan=-9) for i in range(3))
    hsv = np.asarray(img.convert('HSV'), dtype=np.float64) / 255
    hair = (np.abs(px) < 0.09) & (py > 0.83) & (py < 0.93) & (pz > 0.06)
    hh, hs, hv = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    # Olive (hue 45-90°, saturated) or a dark grey (under 0.2: the hood's greyed brown there is lighter); not the black
    # gutters.
    hair &= (lab == 1) & (hv > 0.08) & (((hh > 45) & (hh < 90) & (hs > 0.4) & (hv < 0.3)) | ((hs < 0.3) & (hv < 0.2)))
    lock = lock | (dilate(hair, 1) & (lab == 1))
    w, core, sleeves = clothes(img, lab, face, isl, rope, tool, lock)
    out = repaint(img, w, Image.open(a.ao), [int(c) for c in a.beige.split(',')])
    # The sleeves one plain navy shaded by the same occlusion, whole in teamSkin's mask: their light seams and
    # grey-blue highlights showed white and blue on a red team (the user, 29/11).
    shade = np.asarray(repaint(Image.new('RGB', img.size), np.ones(img.size[::-1]), Image.open(a.ao), (255, 255, 255)), dtype=np.float64)[..., 0] / 255
    rgb = np.asarray(out, dtype=np.float64) / 255
    rgb[sleeves] = np.clip((0.21 * shade[sleeves])[:, None] * np.array([0.45, 0.97, 2.59]), 0, 1)
    out = Image.fromarray(np.round(rgb * 255).astype(np.uint8))
    scale = max(1, size // 512)
    # The rope in plain hemp, its strands kept faintly; the tool in clean steel, its shape kept.
    out = solid(out, rope, (172, 146, 104), 0.35, 0.8, 1.1, scale)
    out = solid(out, tool, (186, 190, 198), 0.7, 0.6, 1.2, scale)
    # The plastron over the cloth: its inside in a blue the team mask takes whole (teamSkin paints it the team's
    # colour, as the sleeves), its edge a lighter beige; both with the cloth's folds.
    inner, border = plastron(pos, nrm)
    inner &= w > 0.5
    border &= w > 0.5
    rgb = np.asarray(out, dtype=np.float64) / 255
    fold = np.clip((rgb @ [0.299, 0.587, 0.114]) / np.median((rgb @ [0.299, 0.587, 0.114])[w > 0.5]), 0.8, 1.1)
    rgb[inner] = np.array([34, 70, 170]) / 255 * fold[inner][:, None]
    rgb[border] = np.clip(np.array([232, 220, 190]) / 255 * fold[border][:, None], 0, 1)
    out = Image.fromarray(np.round(rgb * 255).astype(np.uint8))
    w = np.where(inner | border, 1.0, w)
    # Nor is the skin lightened: kept exactly as it was, face and hands.
    out, g = lighten(out, a.rest_gain, a.gamma, keep=(w > 0) | (skin_of(img, face) > 0.05) | rope | tool | lock)
    protected = skin_of(img, face) > 0.05
    out = team_fix(out, protected | (w > 0.5))
    out = seam_fix(out, w, protected | rope | tool | lock | sleeves)
    # The gutters along the sleeves take their navy first, 2 px (filled with the beige beside them, they drew pale
    # lines along the sleeves' seams).
    rgb = np.asarray(out, dtype=np.float64)
    grown = sleeves.copy()
    for _ in range(2):
        ring = dilate(grown, 1) & ~grown & (lab == 0) & ~(w > 0.5)
        acc = sum(np.roll(np.roll(rgb * grown[..., None], dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
        cnt = sum(np.roll(np.roll(grown, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
        rgb[ring] = acc[ring] / np.maximum(cnt[ring], 1)[:, None]
        grown |= ring
    out = Image.fromarray(np.round(rgb).astype(np.uint8))
    lab = np.where(grown & (lab == 0), 2, lab)  # done: the gutters' fill leaves them
    out = fill_gutters(out, lab, max(4, size // 64), img)
    if a.mask:
        rgb = np.asarray(img, dtype=np.float64)
        Image.fromarray(np.round(rgb * (1 - 0.7 * w[..., None]) + np.array([255, 0, 255]) * 0.7 * w[..., None]).astype(np.uint8)).save(a.mask)
    if a.dst.endswith('.glb'):
        old, new = write_glb_image(a.src, a.dst, out, a.quality)
        print(f'rest gamma {g:.4f}, image {old} -> {new} octets')
    else:
        out.save(a.dst)
        print(f'rest gamma {g:.4f}')


if __name__ == '__main__':
    main()
