"""The five dead trees' paints on one 2048 x 2048 sheet, all at one scale (backlog 690).
atlas_arbres.py <folder of their -jeu.png>: arbres.png and arbres.json, {tree: [its piece, x, y, w, h]} in parts of the sheet."""
import json, sys
from PIL import Image
D, N, GAP = sys.argv[1], 2048, 8
im = {n: Image.open(f'{D}/{n}-jeu.png').convert('RGBA') for n in ('sec', 'penche', 'fendu', 'souche', 'muret')}
def lay(k):
    """The sheet's rows at scale k, tallest first, each on the first row it fits; None when it overflows."""
    rows, out, top = [], {}, 0
    for n in sorted(im, key=lambda n: -im[n].height):
        w, h = round(im[n].width * k), round(im[n].height * k); row = next((r for r in rows if r[1] + w <= N), None)
        if not row: row = [top, 0]; rows.append(row); top += h + GAP
        out[n] = (row[1], row[0], w, h); row[1] += w + GAP
    return out if top <= N + GAP and max(x + w for x, _, w, _ in out.values()) <= N else None
k = next(k / 200 for k in range(200, 40, -1) if lay(k / 200)); at = lay(k); sheet = Image.new('RGBA', (N, N))
def small(i, s):  # colour and alpha apart: the colour under the alpha is read too
    o = i.convert('RGB').resize(s, Image.LANCZOS).convert('RGBA'); o.putalpha(i.getchannel('A').resize(s, Image.LANCZOS)); return o
for n, (x, y, w, h) in at.items(): sheet.paste(small(im[n], (w, h)), (x, y))
sheet.save(f'{D}/arbres.png'); json.dump({n: [f'san_arbre{3 + j}', *(v / N for v in at[n])] for j, n in enumerate(im)}, open(f'{D}/arbres.json', 'w')); print(f'echelle {k}, soit {190 * k:.0f} px par case', at)
