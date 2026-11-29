"""Lightens a model's base colour (the Serfs read near black at game scale, backlog 126): the mean luminance raised by
a share (0.45: +45 %) with a gamma on luminance, so darks and mid-tones rise most and the lights are not washed out,
each pixel's hue kept (its RGB scaled together). The team colour zone (teamSkin's teamMask, render/models.ts) is left
as it was, and no pixel is lifted into it.

Works on the first embedded image of a .glb (written back in place, the buffer views after it moved; meshopt views
included) or on a plain image file. `--gamma` reuses a gamma found before (the 2K HD source gets the 512 one's).

Usage: python3 tools/meshy/lighten.py IN OUT --gain 0.45 [--gamma G] [--quality 80]
Needs numpy and Pillow.
"""
import argparse, io, json, struct

import numpy as np
from PIL import Image


def team_zone(rgb):
    """teamSkin's mask (render/models.ts): smoothstep(0.03, 0.12, b - max(r * 1.5, g))."""
    d = rgb[..., 2] - np.maximum(rgb[..., 0] * 1.5, rgb[..., 1])
    t = np.clip((d - 0.03) / 0.09, 0, 1)
    return t * t * (3 - 2 * t), d


def lighten(img, gain, gamma=None, keep=None):
    """`keep`: a boolean map of pixels left alone (a part repainted already), out of the gamma's measure too."""
    rgb = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    mask, d = team_zone(rgb)
    lum = rgb @ [0.299, 0.587, 0.114]
    free = (mask == 0) if keep is None else (mask == 0) & ~keep
    if gamma is None:  # the gamma that raises the mean luminance off the team zone by `gain`
        target, lo, hi = lum[free].mean() * (1 + gain), 0.05, 1.0
        for _ in range(60):
            gamma = (lo + hi) / 2
            lo, hi = (gamma, hi) if (lum[free] ** gamma).mean() > target else (lo, gamma)
    k = np.where(lum > 1e-4, lum ** gamma / np.maximum(lum, 1e-4), 1)
    # The pixel's channels scaled together (hue kept), the brightest held at 1.
    k = np.minimum(k, 1 / np.maximum(rgb.max(axis=-1), 1e-4))
    # Not into the team zone: b - max(1.5 r, g) scales with k, kept under its 0.03 threshold (0.025: the 8-bit
    # rounding and the WebP after it).
    k = np.where((d > 0) & (d < 0.03), np.minimum(k, 0.025 / np.maximum(d, 1e-6)), k)
    # The team zone, its soft edge included, untouched.
    k = np.where(free, np.maximum(k, 1), 1)
    out = rgb * k[..., None]
    return Image.fromarray(np.round(out * 255).clip(0, 255).astype(np.uint8)), gamma


def read_glb_image(path):
    """The first embedded image of a .glb, and its mime type."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    view = j['bufferViews'][j['images'][0]['bufferView']]
    start = 20 + n + 8 + view.get('byteOffset', 0)
    return Image.open(io.BytesIO(b[start:start + view['byteLength']])), j['images'][0]['mimeType']


def write_glb_image(src, dst, img, quality=80):
    """`src` with its first embedded image replaced by `img` (same format), written to `dst`; the buffer views after
    it moved (meshopt views included). Returns the old and new image sizes in bytes."""
    b = open(src, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    binary = b[20 + n + 8:]
    view = j['bufferViews'][j['images'][0]['bufferView']]
    start, size = view.get('byteOffset', 0), view['byteLength']
    buf = io.BytesIO()
    fmt = {'image/webp': 'WEBP', 'image/png': 'PNG', 'image/jpeg': 'JPEG'}[j['images'][0]['mimeType']]
    img.save(buf, fmt, **({} if fmt == 'PNG' else {'quality': quality}))
    data = buf.getvalue()
    pad = lambda x: (x + 3) & ~3
    shift = pad(len(data)) - pad(size)
    after = start + pad(size)
    binary = binary[:start] + data + b'\0' * (pad(len(data)) - len(data)) + binary[after:]
    # Every view of buffer 0 after the image moves by `shift` (meshopt keeps its compressed data there too).
    for v in j['bufferViews']:
        for ref in [v, v.get('extensions', {}).get('EXT_meshopt_compression')]:
            if ref and ref.get('buffer', 0) == 0 and ref.get('byteOffset', 0) >= after:
                ref['byteOffset'] += shift
    view['byteLength'] = len(data)
    j['buffers'][0]['byteLength'] += shift
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (pad(len(js)) - len(js))
    binary = binary[:pad(len(binary))] + b'\0' * (pad(len(binary)) - len(binary))
    body = struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(binary)) + b'BIN\0' + binary
    open(dst, 'wb').write(b[:8] + struct.pack('<I', 12 + len(body)) + body)
    return size, len(data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--gain', type=float, default=0.45)
    ap.add_argument('--gamma', type=float)
    ap.add_argument('--quality', type=int, default=80)  # the shipped WebPs' own (re-encoded at 80: the same size)
    a = ap.parse_args()
    if not a.src.endswith('.glb'):
        out, g = lighten(Image.open(a.src), a.gain, a.gamma)
        out.save(a.dst)
        print(f'gamma {g:.4f}')
        return
    out, g = lighten(read_glb_image(a.src)[0], a.gain, a.gamma)
    old, new = write_glb_image(a.src, a.dst, out, a.quality)
    print(f'gamma {g:.4f}, image {old} -> {new} octets')


if __name__ == '__main__':
    main()
