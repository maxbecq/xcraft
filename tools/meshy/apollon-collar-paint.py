"""apollon-collar-paint.py in.glb tex.png out.glb out.png: the paint of the band round his neck given clean edges.

The user (07/12, six-angle board, face view): "clean the edges of this section of the cape knotted round the neck."
There the blue of the band and the white of the marble meet inside the triangles, in a frayed line: white teeth bite
into the band and blue specks lie on the marble. In the REGION (y range, distance from the neck's axis), each face is
given one paint: the one most of its texels already have; a face with MAJ (2) neighbours of the other paint takes theirs
(PASSES). Texels of a face that do not match its paint are refilled with the mean of the texels that do (of the face,
or failing that of its neighbours, or of the region). The edge between band and marble then follows the faces' edges.
Then the whole texture is padded: texels under no triangle take their covered neighbours' paint (see PAD below).
The new paint is written to out.png and, as JPEG, put in place of the glb's base colour image (the views after it moved).

  blender -b --factory-startup --disable-autoexec --python tools/meshy/apollon-collar-paint.py -- in.glb tex.png out.glb out.png
"""
import json, os, struct, subprocess, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index('--') + 1:]
b = open(A[0], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n])
BIN = bytes(b[20 + n + 8:20 + n + 8 + struct.unpack('<I', b[20 + n:24 + n])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(BIN[o:o + a['count'] * NC[a['type']] * np.dtype(DT[a['componentType']]).itemsize], DT[a['componentType']]).reshape(a['count'], -1).astype(float)
pr = J['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']); U = acc(pr['attributes']['TEXCOORD_0']); I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
im = bpy.data.images.load(A[1]); W, H = im.size
T = np.array(im.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3].copy()  # row 0 = image top = glTF v 0

Y0, Y1 = map(float, os.environ.get('REGION_Y', '1.36,1.62').split(','))
RAD = float(os.environ.get('REGION_R', '0.40')); PASSES = int(os.environ.get('PASSES', '2')); MAJ = int(os.environ.get('MAJ', '2'))
isblue = lambda t: (t[..., 2] > t[..., 0] * 1.4) & (t[..., 2] > 0.15)

live = I[:, 0] != I[:, 1]
c = P[I].mean(1)
nk = live & (c[:, 1] > 1.62) & (c[:, 1] < 1.68)
ax = c[nk][:, [0, 2]].mean(0)
ZMAX = float(os.environ.get('REGION_Z', '9'))  # only faces behind this depth (his back, for his cape)
reg = live & (c[:, 1] > Y0) & (c[:, 1] < Y1) & (np.hypot(c[:, 0] - ax[0], c[:, 2] - ax[1]) < RAD) & (c[:, 2] < ZMAX)
F = np.nonzero(reg)[0]

def texels(f):
    """Texel rows and columns inside the face's UV triangle (half a texel of slack, so seams are covered)."""
    uv = U[I[f]] * [W, H] - 0.5
    x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); q = np.stack([xs.ravel(), ys.ravel()], 1).astype(float)
    a, b_, c_ = uv; m = np.linalg.det(np.array([b_ - a, c_ - a]).T)
    if abs(m) < 1e-9: return np.zeros(0, int), np.zeros(0, int)
    inv = np.linalg.inv(np.array([b_ - a, c_ - a]).T); l = (q - a) @ inv.T; l0 = 1 - l.sum(1)
    tol = 0.5 / max(1.0, np.sqrt(abs(m)))
    ok = (l[:, 0] >= -tol) & (l[:, 1] >= -tol) & (l0 >= -tol)
    r, cc = np.clip(q[ok, 1].astype(int), 0, H - 1), np.clip(q[ok, 0].astype(int), 0, W - 1)
    return r, cc
TX = {f: texels(f) for f in F}
lab = {f: (isblue(T[TX[f]]).mean() > 0.5) if len(TX[f][0]) else None for f in F}

# neighbours by welded edges
_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel(); TW = wid[I]
ed = {}
for f in np.nonzero(live)[0]:
    t = TW[f]
    for a_, b2 in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): ed.setdefault((min(a_, b2), max(a_, b2)), []).append(f)
nb = {f: [g for a_, b2 in ((TW[f][0], TW[f][1]), (TW[f][1], TW[f][2]), (TW[f][2], TW[f][0])) for g in ed[(min(a_, b2), max(a_, b2))] if g != f] for f in F}
flips = 0
for _ in range(PASSES):
    for f in F:
        ls = [lab.get(g) for g in nb[f] if lab.get(g) is not None]
        if lab[f] is not None and len(ls) >= 2 and sum(x != lab[f] for x in ls) >= MAJ: lab[f] = not lab[f]; flips += 1
# refill
mean_of = {}
for want in (True, False):
    px = np.concatenate([T[TX[f]][isblue(T[TX[f]]) == want] for f in F if lab[f] is not None] or [np.zeros((0, 3))])
    mean_of[want] = px.mean(0) if len(px) else np.array([0.13, 0.25, 0.8] if want else [0.87, 0.84, 0.81])
T2 = T.copy(); changed = 0
for f in F:
    if lab[f] is None: continue
    px = T[TX[f]]; good = isblue(px) == lab[f]
    if good.all(): continue
    if good.sum() >= 3: fill = px[good].mean(0)
    else:
        q = [T[TX[g]][isblue(T[TX[g]]) == lab[f]] for g in nb[f] if g in TX]
        q = np.concatenate(q) if q else np.zeros((0, 3)); fill = q.mean(0) if len(q) >= 3 else mean_of[lab[f]]
    r, cc = TX[f]; T2[r[~good], cc[~good]] = fill; changed += int((~good).sum())
print('neck axis', np.round(ax, 3), 'faces in region', len(F), 'paint flipped', flips, 'texels refilled', changed)

# padding: texels under no triangle (gaps between UV islands) are what the GPU's mipmaps blend in at a distance, and
# they were left white: they show as white teeth along the band's edge. Every such texel takes, pass after pass
# (PAD), the mean of its covered or already padded neighbours, so each island's own paint runs out past its border.
own = np.zeros((H, W), bool)
for f in np.nonzero(live)[0]:
    uv = U[I[f]] * [W, H] - 0.5
    x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
    xs, ys = np.meshgrid(np.arange(max(0, x0), min(W - 1, x1) + 1), np.arange(max(0, y0), min(H - 1, y1) + 1))
    q = np.stack([xs.ravel(), ys.ravel()], 1).astype(float); a_, b_, c_ = uv; M = np.array([b_ - a_, c_ - a_]).T
    if abs(np.linalg.det(M)) < 1e-9: continue
    l = (q - a_) @ np.linalg.inv(M).T; ok = (l[:, 0] >= -1e-3) & (l[:, 1] >= -1e-3) & (l.sum(1) <= 1 + 1e-3)
    own[q[ok, 1].astype(int), q[ok, 0].astype(int)] = True
PAD = int(os.environ.get('PAD', '8')); filled = own.copy(); padded = 0
for _ in range(PAD):
    s3 = np.zeros((H, W, 3)); k = np.zeros((H, W))
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
        sh = np.roll(np.roll(filled, dy, 0), dx, 1); st = np.roll(np.roll(T2, dy, 0), dx, 1)
        s3 += st * sh[..., None]; k += sh
    new = ~filled & (k > 0)
    T2[new] = s3[new] / k[new, None]; filled |= new; padded += int(new.sum())
print('texels under triangles', int(own.sum()), 'padded', padded)

out = bpy.data.images.new('p', W, H, alpha=True); px = np.ones((H, W, 4), np.float32); px[:, :, :3] = T2[::-1]
out.pixels[:] = px.ravel(); out.filepath_raw = A[3]; out.file_format = 'PNG'; out.save()
jpg = A[3][:-4] + '.jpg'; subprocess.run(['magick', A[3], '-quality', os.environ.get('JPGQ', '95'), jpg], check=True); JP = open(jpg, 'rb').read()
img = [x for x in J['images'] if x.get('name') == 'Material_0_baseColor'][0]; v = J['bufferViews'][img['bufferView']]
o = v.get('byteOffset', 0); nxt = min([x.get('byteOffset', 0) for x in J['bufferViews'] if x.get('byteOffset', 0) > o] or [len(BIN)])
NB = BIN[:o] + JP + b'\0' * (-len(JP) % 4); grow = len(NB) - nxt; NB += BIN[nxt:]  # the views after it move with it
for x in J['bufferViews']:
    if x.get('byteOffset', 0) > o: x['byteOffset'] = x.get('byteOffset', 0) + grow
v['byteLength'] = len(JP); NB += b'\0' * (-len(NB) % 4); J['buffers'][0]['byteLength'] = len(NB)
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(A[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(NB)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(NB), 0x004E4942) + NB)
print('wrote', A[2])
