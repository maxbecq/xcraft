"""The Serf's clothes from brown to beige (the user, 29/11): cloak, tunic and hood repainted in a linen or unbleached
canvas beige, their shading and folds kept; skin, metal, boots, straps and the team colour zone untouched. The rest is
then lightened a little (lighten.py: the beige already lifts the figure a lot).

The clothes are found by where they are and what colour they are: atlas pixels painted by the triangles of the body's
bones (trunk, shoulders and upper arms, hips, legs, head: uvbones.mjs) and brown (hue 12-50°, saturation over 0.25,
value 0.06-0.45). Hands, forearms, feet stay out (gloves, boots), and so does whatever is lighter or not brown. Skin is
kept exactly as it was (the user, 29/11: the light beige had whitened the face): the face's place on the atlas (the
front of the head and neck) is left whole, skin, beard and brows.
The cloth's shading is smoothed (a bilateral filter on its luminance: the stains and noise of the original, amplified
by the beige, read as dirty close up), and the islands' edges, darkened by the original's antialiasing, take the
cloth's shading from their neighbours. The gutters between the UV islands are then filled with the islands' edge
colours (else the mipmaps blend the islands' edges with the black gutters: dark seams far off).

Usage: python3 tools/meshy/serf_beige.py SRC(.glb|.png) UV.json DST --beige 196,174,136 --rest-gain 0.25 [--gamma G]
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
            sleeves |= m & dilate(blue & m, 1) & ~(erode(dilate((brown > 0.5) & m, 2), 2) & ~team)
    skin = skin_of(img, face)
    metal = (s < 0.12) & (v > 0.3)
    keep = sleeves | metal | rope | tool | lock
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
    return w, core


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


def repaint(img, weight, core, beige):
    """Beige with the cloth's own shading: its luminance against the clothes' median, flattened (power 0.5) and held
    within 0.75-1.1 (at 0.8 and unheld, the folds' lights went white; lower, its stains read as dirty)."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    scale = max(1, img.size[0] // 512)  # the filters' reach in pixels of the 512 atlas
    # The folds only: the cloth's own brown smoothed wide (a bilateral of 4 px, weak in luminance), spread over the
    # pixels that were not of it (seams, stains, the hood's dark inside), shading held within 0.75-1.1.
    lum = spread(bilateral(rgb @ [0.299, 0.587, 0.114], core, r=4 * scale, sigma_s=3.0 * scale, sigma_r=0.15), core, 6 * scale)
    mid = np.median(lum[core])
    shade = np.clip((np.maximum(lum, 1e-4) / mid) ** 0.5, 0.75, 1.1)
    out = np.clip(np.array(beige) / 255 * shade[..., None], 0, 1)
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
    ap.add_argument('--mask', help='also write the clothes mask over the atlas here, to check it')
    a = ap.parse_args()
    img = read_glb_image(a.src)[0] if a.src.endswith('.glb') else Image.open(a.src)
    img = img.convert('RGB')
    size = img.size[0]
    lab, face, isl, where = islands(a.uv, size)
    rope, tool, lock = pieces(img, isl, where, size)
    w, core = clothes(img, lab, face, isl, rope, tool, lock)
    out = repaint(img, w, core, [int(c) for c in a.beige.split(',')])
    scale = max(1, size // 512)
    # The rope in plain hemp, its strands kept faintly; the tool in clean steel, its shape kept.
    out = solid(out, rope, (172, 146, 104), 0.35, 0.8, 1.1, scale)
    out = solid(out, tool, (186, 190, 198), 0.7, 0.6, 1.2, scale)
    # Nor is the skin lightened: kept exactly as it was, face and hands.
    out, g = lighten(out, a.rest_gain, a.gamma, keep=(w > 0) | (skin_of(img, face) > 0.05) | rope | tool | lock)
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
