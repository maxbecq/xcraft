"""Undoes the game's Z unit grade on a model's base colour, so the game shows the colours baked in Blender (the Drone,
user 21/12: « Le bras paraît très rouge, le reste du véhicule très sombre »). teamSkin (render/models.ts) takes each Z
unit's paint, in linear light, to pow(paint, 1.4) and its saturation to 1.5 about the luminance; this writes the paint
that comes out as the bake: the saturation over 1.5 first, then the power 1 / 1.4. The pixels teamSkin leaves alone
(zKeep: the team blue, the cyan) stay as they are.

Usage: python3 tools/meshy/zungrade.py IN.glb OUT.glb   (the first image: the base colour; tools/meshy/glbtexture.py)
       python3 tools/meshy/zungrade.py IN.png OUT.png   (a bake, before it goes in its model: compressed once)
Needs Pillow.
"""
import io, json, os, random, struct, subprocess, sys, tempfile

from PIL import Image

LUM = (0.3, 0.59, 0.11)


def keep(p):
    """teamSkin's zKeep on linear paint p."""
    t = min(max((p[2] - max(p[0] * 1.5, p[1]) - 0.03) / 0.09, 0.0), 1.0)
    cyan = p[1] >= 0.5 and p[2] >= 0.5 and p[0] <= 0.6 * p[1]
    return 1.0 if cyan else t * t * (3 - 2 * t)


def sat(p, k):
    lum = sum(a * b for a, b in zip(p, LUM))
    return [min(max(lum + (c - lum) * k, 0.0), 1.0) for c in p]


def grade(p):
    return sat([c ** 1.4 for c in p], 1.5)


def ungrade(p):
    return [c ** (1 / 1.4) for c in sat(p, 1 / 1.5)]


def lin(s):
    return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4


def srgb(c):
    return c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def run(px):
    p = [lin(c / 255) for c in px]
    k = keep(p)
    u = ungrade(p)
    return tuple(int(min(max(srgb(a * (1 - k) + b * k), 0.0), 1.0) * 255 + 0.5) for a, b in zip(u, p))


if __name__ == '__main__':
    if sys.argv[1] == '--test':
        rnd = random.Random(1)
        for _ in range(200):
            p = [rnd.random() * 0.8 for _ in range(3)]
            assert max(abs(a - b) for a, b in zip(grade(ungrade(p)), p)) < 0.03, p
        print('ok')
        sys.exit()
    src, dst = sys.argv[1:3]

    def ungraded(im):
        cache = {}
        out = Image.new('RGB', im.size)
        out.putdata([cache.setdefault(px, run(px)) if px not in cache else cache[px] for px in im.get_flattened_data()])
        return out
    if src.endswith('.png'):
        ungraded(Image.open(src).convert('RGB')).save(dst)
        sys.exit()
    b = open(src, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    v = j['bufferViews'][j['images'][0]['bufferView']]
    bo = 20 + jl + 8
    raw = b[bo + v.get('byteOffset', 0): bo + v.get('byteOffset', 0) + v['byteLength']]
    out = ungraded(Image.open(io.BytesIO(raw)).convert('RGB'))
    with tempfile.TemporaryDirectory() as t:
        out.save(os.path.join(t, 'base.png'))
        subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'glbtexture.py'), src, os.path.join(t, 'base.png'), dst, '92'], check=True)
