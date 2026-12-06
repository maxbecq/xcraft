# python3 shieldfit.py in.png out.png: a painted shield face (codex) fitted to the shield's UVs: its disc found (where it
# differs from the corners' colour), cropped to its bounding square and scaled to 1024, so its rim lies on the UVs' rim.
import sys
from PIL import Image, ImageChops
im = Image.open(sys.argv[1]).convert("RGB")
corner = Image.new("RGB", im.size, im.getpixel((4, 4)))
box = ImageChops.difference(im, corner).convert("L").point(lambda v: 255 if v > 30 else 0).getbbox()
x0, y0, x1, y1 = box
s = max(x1 - x0, y1 - y0); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
im.crop((round(cx - s / 2), round(cy - s / 2), round(cx + s / 2), round(cy + s / 2))).resize((1024, 1024), Image.LANCZOS).save(sys.argv[2])
print("disc", box)
