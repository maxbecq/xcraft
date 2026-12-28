"""The upper cliffs' painted rock, kept in the alpha (0.4 to 1) of the volcano's cliff picture (src/terrain.ts PAINTED).
python volcan_haut.py CLIFF.webp PAINTED.png OUT.webp [CONTRAST] (numpy, scipy, Pillow)."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

LUM = [.2126, .7152, .0722]
cliff = np.asarray(Image.open(sys.argv[1]).convert('RGB'))
h, w = cliff.shape[:2]
rock = ((np.asarray(Image.open(sys.argv[2]).convert('RGB').resize((w, h), Image.LANCZOS)) / 255) ** 2.2) @ LUM
for axis in (0, 1):  # its end laid over its start: it tiles whatever its painter left
    a = np.moveaxis(rock, axis, 0)
    n = len(a) - len(a) // 14
    t = np.linspace(0, 1, len(a) - n)[:, None]
    t = t * t * (3 - 2 * t)
    out = a[:n].copy()
    out[:len(t)] = a[:len(t)] * t + a[n:] * (1 - t)
    rock = np.moveaxis(out, 0, axis)
rock = np.asarray(Image.fromarray(rock.astype('float32')).resize((w, h), Image.LANCZOS)).clip(1e-4)
rock = rock ** float(sys.argv[4] if len(sys.argv) > 4 else 1)
grain = np.log((cliff / 255) ** 2.2 @ LUM + 0.01)
grain -= nd.gaussian_filter(grain, 2.5, mode='wrap')
rock *= np.exp(0.8 * grain.clip(-0.35, 0.35))  # the old picture's grain, not its cracks: of one stone with the lower cliffs
rock *= (((cliff / 255) ** 2.2) @ LUM).mean() / rock.mean()  # as light as the rock it stands for
alpha = 0.4 + 0.6 * rock.clip(0, 1) ** (1 / 2.2)
Image.fromarray(np.dstack([cliff, (alpha * 255).round().astype('uint8')])).save(sys.argv[3], quality=92, method=6, exact=True)
