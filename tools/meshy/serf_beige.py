"""The Serf's clothes from brown to beige (the user, 29/11): cloak, tunic and hood repainted in a linen or unbleached
canvas beige, their shading and folds kept; skin, metal, boots, straps and the team colour zone untouched. The rest is
then lightened a little (lighten.py: the beige already lifts the figure a lot).

The clothes are found by where they are and what colour they are: atlas pixels painted by the triangles of the body's
bones (trunk, shoulders, hips, legs, head: uvbones.mjs) and brown (hue 12-50°, saturation over 0.25, value 0.06-0.45).
Hands, forearms, feet stay out (skin, gloves, boots), and so does whatever is lighter (skin, canvas) or not brown.
The gutters between the UV islands are then filled with the islands' edge colours (else the mipmaps blend the
islands' edges with the black gutters: dark seams far off).

Usage: python3 tools/meshy/serf_beige.py SRC(.glb|.png) UV.json DST --beige 196,174,136 --rest-gain 0.25 [--gamma G]
UV.json: node tools/meshy/uvbones.mjs public/models/serf-meshy.glb UV.json. Needs numpy and Pillow.
"""
import argparse, json, os, sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lighten import lighten, read_glb_image, team_zone, write_glb_image  # noqa: E402

CLOTHED = {'Head', 'neck', 'Spine', 'Spine01', 'Spine02', 'Hips', 'LeftShoulder', 'RightShoulder', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'}


def islands(uv_json, size):
    """Per atlas pixel: 1 where an island of the clothed bones paints it, 2 where another island does, 0 in the gutters.
    A UV island (triangles joined by their vertices) goes by the bone of most of its triangles: by triangle, the hood's
    edge went to the arm's bone and stayed brown in spikes."""
    lab = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(lab)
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
        for tri in tris:
            v = votes[find(tri[0])]
            d.polygon([(uv[i][0] * size, uv[i][1] * size) for i in tri], fill=1 if v[0] >= v[1] else 2)
    return np.array(lab)


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def clothes(img, lab):
    """The clothes' weight per pixel, 0 to 1, soft at the colour limits so no hard seam shows."""
    hsv = np.asarray(img.convert('HSV'), dtype=np.float64) / 255
    h, s, v = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    w = smooth(h, 8, 14) * (1 - smooth(h, 46, 54)) * smooth(s, 0.18, 0.28) * smooth(v, 0.03, 0.07) * (1 - smooth(v, 0.42, 0.5))
    free = (lab == 1) & (team_zone(np.asarray(img.convert('RGB'), dtype=np.float64) / 255)[0] == 0)
    # The specks inside the cloth that miss the colour range (dark creases, stains) close up with it (a closing of
    # 3 px), all but skin (light, orange) and grey metal.
    core = (w > 0.5) & free
    closed = erode(dilate(core, 3), 3)
    skin = (v > 0.42) & (h > 12) & (h < 35) & (s > 0.35)
    metal = s < 0.12
    return np.maximum(w * free, 0.9 * (closed & free & ~skin & ~metal))


def dilate(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dy * dy + dx * dx <= r * r:
                out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def erode(m, r):
    return ~dilate(~m, r)


def repaint(img, weight, beige):
    """Beige with the cloth's own shading: its luminance against the clothes' median, flattened (power 0.55) and held
    within 0.45-1.18 (at 0.8 and unheld, the folds' lights went white)."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    lum = rgb @ [0.299, 0.587, 0.114]
    mid = np.median(lum[weight > 0.5])
    shade = np.clip((np.maximum(lum, 1e-4) / mid) ** 0.55, 0.45, 1.18)
    out = np.clip(np.array(beige) / 255 * shade[..., None], 0, 1)
    return Image.fromarray(np.round((rgb * (1 - weight[..., None]) + out * weight[..., None]) * 255).astype(np.uint8))


def fill_gutters(img, lab, steps):
    """Each gutter pixel takes the mean of its painted neighbours, ring by ring outward from the islands."""
    rgb = np.asarray(img, dtype=np.float64)
    done = lab > 0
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
    lab = islands(a.uv, size)
    w = clothes(img, lab)
    out = repaint(img, w, [int(c) for c in a.beige.split(',')])
    out, g = lighten(out, a.rest_gain, a.gamma, keep=w > 0)
    out = fill_gutters(out, lab, max(4, size // 64))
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
