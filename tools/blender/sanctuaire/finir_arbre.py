"""A dead tree's finished paint (backlog 690), from the image tool's repaint of motte.py's base: how far its edges moved is
printed, the teal is cut away and washed out of the edges, its tone brought to the sanctuary's other trees.
finir_arbre.py <folder> <name> <repaint.png>: <name>-fini.png out, for arbres.py."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
D, n, paint = sys.argv[1:4]
b = np.asarray(Image.open(f'{D}/{n}-a-peindre.png').convert('RGB'), np.float32); im = Image.open(paint).convert('RGB'); print(n, im.size)
a = np.asarray(im.resize((b.shape[1], b.shape[0]), Image.LANCZOS) if im.size != (b.shape[1], b.shape[0]) else im, np.float32)
g = np.asarray(Image.open(f'{D}/{n}-genre.png').convert('RGBA'), np.float32) / 255; wood = g[..., 0] * g[..., 3] > 0.5
far = lambda c: np.abs(c - nd.median_filter(c[::8, ::8], (1, 1, 1))[[0, -1]][:, [0, -1]].mean((0, 1))).max(2)
d = far(a); inn = nd.distance_transform_edt(wood); out = nd.distance_transform_edt(~wood); off = []
mine = (d > 40) & (g[..., 1] < 0.5) | wood & (d > 40)  # the wood against the bare teal: where its outline stands now
rim = wood & (inn < 1.5) & (nd.minimum_filter(g[..., 3], 9) < 0.5); edge = nd.distance_transform_edt(~(mine & ~nd.binary_erosion(mine)))
if rim.any(): print('outline moved: median %.1f px, 95%% %.1f px' % (np.median(edge[rim]), np.percentile(edge[rim], 95)))
al = np.clip((d - 16) / 36, 0, 1); al[inn > 4] = 1; cut = np.asarray(Image.open(f'{D}/{n}-decoupe.png').getchannel('A'), np.float32) / 255; al = np.maximum(al, np.clip((nd.gaussian_filter(cut, 3) - 0.7) * 6, 0, 1));  # the turf round the foot is whole, dark blades and all
al[(out > 5) & (g[..., 3] < 0.5)] = 0
lone, k = nd.label(al > 0.3); size = nd.sum(al > 0.3, lone, range(k + 1)); al[(size[lone] < 12) & (al < 1)] = 0  # no crumbs of the background
grey = nd.gaussian_filter(np.clip((38 - (a.max(2) - a.min(2))) / 14, 0, 1), 2)[..., None] * (n == 'muret')  # the wall's blocks, toward the sanctuary's own blue stone
if n == 'souche': k = np.clip((a[..., 1] - a[..., 0] - 12) / 25, 0, 1)[..., None]; a = a * (1 - k) + a * np.array((1.35, 0.92, 0.62)) * k  # its turf came out too blue
i = nd.distance_transform_edt(al < 0.98, return_distances=False, return_indices=True); c = a[i[0], i[1]]
c = c * (1 - grey) + c * np.array((0.92, 1.06, 1.2)) * grey; c = np.clip(c * np.array({'penche': (0.54, 0.66, 0.68), 'muret': (0.58, 0.7, 0.68), 'sec': (0.66, 0.74, 0.72)}.get(n, (0.62, 0.72, 0.66))), 0, 255)
Image.fromarray(np.dstack([c, al * 255]).round().astype(np.uint8), 'RGBA').save(f'{D}/{n}-fini.png')
