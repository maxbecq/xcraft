# Point 423 (Adrien 20/12: « supprimer l'antenne blanche sur le toit »): the Intelligence centrale's dome top, where the
# dish's base stood, repainted on its texture (the dome's faces under the base were never painted: a blue grid).
# B: the dome's copper carried in from the ring around it. C: the same with a small dark hatch on it.
# Usage: python3 tools/blender/z_intelligence_toit.py <in.png> <out.png> B|C
import math, sys
from PIL import Image, ImageDraw, ImageFilter

src, dst, mode = sys.argv[1:4]
im = Image.open(src).convert('RGB')
k = im.width / 2048
CX, CY, HOLE = 212 * k, 1068 * k, 80 * k  # the unpainted disc, measured on intelligence-v19.png
px = im.load()
out = im.copy()
po = out.load()
for y in range(int(CY - HOLE) - 1, int(CY + HOLE) + 2):
    for x in range(int(CX - HOLE) - 1, int(CX + HOLE) + 2):
        r = math.hypot(x - CX, y - CY)
        if r > HOLE:
            continue
        a = math.atan2(y - CY, x - CX)
        s = HOLE + 6 * k + 14 * k * (1 - r / HOLE)  # the ring just outside, stretched inwards
        po[x, y] = px[int(CX + s * math.cos(a)), int(CY + s * math.sin(a))]
# soften the inward-stretched rays, inside the hole only
blur = out.filter(ImageFilter.GaussianBlur(8 * k))
mask = Image.new('L', im.size, 0)
ImageDraw.Draw(mask).ellipse((CX - HOLE, CY - HOLE, CX + HOLE, CY + HOLE), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(4 * k))
out = Image.composite(blur, out, mask)
if mode == 'C':
    d = ImageDraw.Draw(out)
    R = 44 * k
    d.ellipse((CX - R - 5 * k, CY - R - 5 * k, CX + R + 5 * k, CY + R + 5 * k), fill=(58, 50, 46))
    d.ellipse((CX - R, CY - R, CX + R, CY + R), fill=(34, 32, 33))
    d.ellipse((CX - R * 0.62, CY - R * 0.62, CX + R * 0.62, CY + R * 0.62), outline=(52, 48, 46), width=max(1, int(3 * k)))
    for i in range(4):  # the hatch's four leaves
        a = i * math.pi / 2 + math.pi / 4
        d.line((CX + R * 0.62 * math.cos(a), CY + R * 0.62 * math.sin(a), CX + R * math.cos(a), CY + R * math.sin(a)),
               fill=(52, 48, 46), width=max(1, int(3 * k)))
    for i in range(10):  # rivets on the rim
        a = i * math.pi / 5
        rx, ry = CX + (R + 2.5 * k) * math.cos(a), CY + (R + 2.5 * k) * math.sin(a)
        d.ellipse((rx - 1.6 * k, ry - 1.6 * k, rx + 1.6 * k, ry + 1.6 * k), fill=(96, 84, 74))
out.save(dst)
