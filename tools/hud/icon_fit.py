"""How to frame each icon in the build tree's same box (05/12: the Antre filled its square, the Esprit a third of it).
Reads public/icons/*.png, writes src/game/icon-fit.json: per icon, the scale bringing its drawing to 112/128 of the
square and the shift centring it, only where it is off by more than a little. The named icons' entries alone: others were
set by eye since (the spells' pictures, the Sphinx, the Walkyrie). Run again after re-exporting icons:
    python3 tools/hud/icon_fit.py forge caserne
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FIT = ROOT / 'src/game/icon-fit.json'
out = json.loads(FIT.read_text())
if len(sys.argv) < 2:
    sys.exit('usage: python3 tools/hud/icon_fit.py <icon>... (public/icons/<icon>.png)')
for name in sys.argv[1:]:
    f = ROOT / 'public/icons' / f'{name}.png'
    out.pop(name, None)
    im = Image.open(f).convert('RGBA')
    box = im.getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox()
    if not box:
        continue
    w, h = im.size
    k = min(1.6, max(0.85, 0.875 * max(w, h) / max(box[2] - box[0], box[3] - box[1])))
    # The drawing's middle off the square's, in % of the square, after scaling (translate comes before scale).
    dx = round(-((box[0] + box[2]) / 2 - w / 2) / w * k * 100, 1)
    dy = round(-((box[1] + box[3]) / 2 - h / 2) / h * k * 100, 1)
    if abs(k - 1) > 0.06 or abs(dx) > 3 or abs(dy) > 3:
        out[f.stem] = [round(k, 2), dx, dy]
FIT.write_text(json.dumps(out, separators=(',', ':'), sort_keys=True) + '\n')
print(*(f'{n} {out.get(n, "as drawn")}' for n in sys.argv[1:]), sep='\n')
