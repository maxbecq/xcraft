"""apollon-cape-fill.py in.glb gone.json out.glb: the cape carried up his back to the band round his neck.

The user (07/12, in Blender on apollon-6d20a03d.blend) deleted the bunched cloth across his upper back ("monter
jusqu'à la bande du cou"). Those faces (gone.json, indices into in.glb's triangles) are dropped. Meshy left no back
under that cloth, so the gap is closed by a new sheet spanning the hole's rim (edges between a face kept and a face
dropped: the cape's torn top edge, the band's lower edge, the shoulders), seamless with it:
  - the dropped faces are laid on a flat map (angle round his neck's axis times the rim's mean radius, height); an even
    grid inside them plus the rim is triangulated (constrained Delaunay, rim edges kept);
  - each point sits on the map wrapped round his neck's axis, plus the rim's own offset from that wrap spread smoothly
    inside (Laplace, rim held), so the rim is met exactly and the map's even spacing is kept;
  - soft vertical folds (FOLD deep, every LAMBDA) fade in from the rim over FW; never closer than DMIN outside his own
    surface where there is one under it.
Its faces read a plain block of the cape's blue painted in an empty corner of the texture; each new vertex takes the
skinning (and the other attributes) of the nearest vertex of the cloth left, so it moves with the cape.

  blender -b --factory-startup --disable-autoexec --python tools/meshy/apollon-cape-fill.py -- in.glb gone.json out.glb
"""
import json, os, struct, subprocess, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

A = sys.argv[sys.argv.index('--') + 1:]
b = open(A[0], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n])
BIN = bytes(b[20 + n + 8:20 + n + 8 + struct.unpack('<I', b[20 + n:24 + n])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = v.get('byteStride'); nc = NC[a['type']]; dt = np.dtype(DT[a['componentType']])
    assert not st or st == nc * dt.itemsize, 'interleaved'
    return np.frombuffer(BIN[o:o + a['count'] * nc * dt.itemsize], dt).reshape(a['count'], nc).copy()
pr = J['meshes'][0]['primitives'][0]; attrs = pr['attributes']
P = acc(attrs['POSITION']).astype(float); U = acc(attrs['TEXCOORD_0']).astype(float)
I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
img = [x for x in J['images'] if x.get('name') == 'Material_0_baseColor'][0]; v = J['bufferViews'][img['bufferView']]
raw = subprocess.run(['magick', '-', '-depth', '8', 'rgb:-'], input=BIN[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']], capture_output=True).stdout
TW_, TH_ = 1024, 1024; T = np.frombuffer(raw, np.uint8).reshape(TH_, TW_, 3).astype(float) / 255

gone = np.zeros(len(I), bool); gone[json.load(open(A[1]))] = True
live = (I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])
keep = live & ~gone
uvc = U[I].mean(1); tx = T[np.clip((uvc[:, 1] * TH_).astype(int), 0, TH_ - 1), np.clip((uvc[:, 0] * TW_).astype(int), 0, TW_ - 1)]
cloth = (tx[:, 2] > tx[:, 0] * 1.4) & (tx[:, 2] > 0.15)
envf = lambda k, d: float(os.environ.get(k, d))

H_, DMIN, FOLD, LAMBDA, FW = envf('H', '0.008'), envf('DMIN', '0.006'), envf('FOLD', '0.004'), envf('LAMBDA', '0.06'), envf('FW', '0.04')
BULGE = envf('BULGE', '0')
# the hole's rim: edges between a face kept and a face dropped, on welded positions; the sheet is a membrane spanning it
c3 = P[I].mean(1); gc = P[I[gone]].mean(1)
_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel(); NW = wid.max() + 1
WP = np.zeros((NW, 3)); WP[wid] = P; TWd = wid[I]
ed = {}
for f in np.nonzero(live)[0]:
    t = TWd[f]
    for a_, c_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): ed.setdefault((min(a_, c_), max(a_, c_)), []).append(f)
rim = np.array([k for k, fs in ed.items() if gone[fs].any() and (~gone[fs]).any()])
nk = live & (c3[:, 1] > 1.62) & (c3[:, 1] < 1.68); AX = c3[nk][:, [0, 2]].mean(0)
rv = np.unique(rim); RM = np.hypot(WP[rv, 0] - AX[0], WP[rv, 2] - AX[1]).mean()
# flat map: s = angle round his neck's axis times the mean radius (a = pi straight behind), y up
ang = lambda p: np.arctan2(p[..., 0] - AX[0], p[..., 2] - AX[1]) % (2 * np.pi)
uv2 = lambda p: np.c_[ang(p) * RM, p[..., 1]]
Q = uv2(WP[rv]); vix = {v: k for k, v in enumerate(rv)}
seg = np.array([[vix[a_], vix[c_]] for a_, c_ in rim]); A2, B2 = Q[seg[:, 0]], Q[seg[:, 1]]
GT = np.stack([uv2(P[I[gone]][:, k]) for k in range(3)], 1)  # the dropped faces on the flat map
def inside(q, tol=float(os.environ.get('SLACK', '0.002'))):  # inside one of the dropped faces (tol on the map)
    a, b_, c_ = GT[:, 0], GT[:, 1], GT[:, 2]; v0, v1 = b_ - a, c_ - a; den = v0[:, 0] * v1[:, 1] - v0[:, 1] * v1[:, 0]
    ok = np.abs(den) > 1e-12; den = np.where(ok, den, 1)
    d = q[:, None] - a[None]; l1 = (d[..., 0] * v1[None, :, 1] - d[..., 1] * v1[None, :, 0]) / den; l2 = (v0[None, :, 0] * d[..., 1] - v0[None, :, 1] * d[..., 0]) / den
    e = tol / np.maximum(np.sqrt(np.abs(den)), 1e-6)[None]
    return ((l1 >= -e) & (l2 >= -e) & (l1 + l2 <= 1 + e) & ok[None]).any(1)
def segdist(q):
    d = B2 - A2; t = np.clip(((q[:, None] - A2[None]) * d[None]).sum(2) / np.maximum((d * d).sum(1), 1e-12)[None], 0, 1)
    return np.linalg.norm(q[:, None] - (A2[None] + t[..., None] * d[None]), axis=2).min(1)
lo, hi = Q.min(0), Q.max(0)
gs, gy = np.meshgrid(np.arange(lo[0], hi[0], H_), np.arange(lo[1], hi[1], H_ * 0.866)); gs = gs + (np.arange(gs.shape[0]) % 2)[:, None] * H_ / 2
G = np.c_[gs.ravel(), gy.ravel()]; G = G[inside(G)]; G = G[segdist(G) > H_ * 0.6]
from mathutils.geometry import delaunay_2d_cdt
V2 = np.r_[Q, G]
vo, eo, fo, ov, oe, of_ = delaunay_2d_cdt([Vector(q) for q in V2], [tuple(map(int, s)) for s in seg], [], 0, 1e-7)
V2o = np.array([[v.x, v.y] for v in vo])
tri = np.array([f for f in fo if len(f) == 3]); cen = V2o[tri].mean(1); tri = tri[inside(cen)]
nR = len(rv); NV = len(V2o)
isrim = np.zeros(NV, bool); X = np.zeros((NV, 3))
for k in range(NV):
    o = ov[k]
    if o and o[0] < nR: isrim[k] = True; X[k] = WP[rv[o[0]]]
print('rim vertices', nR, 'inner', int((~isrim).sum()), 'triangles', len(tri), 'cdt verts', NV, 'input', len(V2))
# interior: start on the flat map wrapped round the axis at the rim's mean radius, then relax (Laplace, rim held)
a_ = V2o[:, 0] / RM; X0 = np.c_[AX[0] + RM * np.sin(a_), V2o[:, 1], AX[1] + RM * np.cos(a_)]
# the rim's offset from the flat map wrapped round him is spread inside (Laplace): the map's even spacing is kept
X = np.where(isrim[:, None], X - X0, 0.0)
nb = [[] for _ in range(NV)]
for t in tri:
    for i in range(3): nb[t[i]] += [t[(i + 1) % 3], t[(i + 2) % 3]]
nbl = [np.unique(np.array(x, int)) for x in nb]; free = np.array([k for k in range(NV) if not isrim[k] and len(nbl[k])], int)
ri = np.concatenate([np.full(len(nbl[k]), j) for j, k in enumerate(free)]); ci = np.concatenate([nbl[k] for k in free]); cn = np.bincount(ri, minlength=len(free))[:, None]
for it in range(3000):
    acc_ = np.zeros((len(free), 3)); np.add.at(acc_, ri, X[ci]); X[free] = acc_ / cn
X = X0 + X
# distance to the rim on the map: folds and the bulge fade in from the rim so the seam stays exact
dr = segdist(V2o); w = np.clip(dr / FW, 0, 1); w = w * w * (3 - 2 * w)
out = np.c_[np.sin(a_), np.zeros(NV), np.cos(a_)]
X += out * (BULGE * w)[:, None]
X += out * (FOLD * w * np.sin(2 * np.pi * V2o[:, 0] / LAMBDA))[:, None]
# never inside him: a ray from outside towards the axis; if it meets his own (non-cloth) surface outside the sheet,
# the sheet goes DMIN beyond it
kf = np.nonzero(keep & ~cloth)[0]; tb = BVHTree.FromPolygons([Vector(p) for p in P], [tuple(map(int, I[k])) for k in kf])
pushed = 0
for k in free:
    o = Vector((X[k] + out[k] * 0.5).tolist()); hit = tb.ray_cast(o, Vector((-out[k]).tolist()), 0.5)
    if hit[0] is not None:
        r_hit = 0.5 - hit[3]
        if r_hit > -DMIN: X[k] += out[k] * (r_hit + DMIN); pushed += 1
print('pushed out of him', pushed)
NP = X; tris = tri
fn = np.cross(NP[tris[:, 1]] - NP[tris[:, 0]], NP[tris[:, 2]] - NP[tris[:, 0]])
if ((fn * out[tris[:, 0]]).sum(1) < 0).mean() > 0.5: tris = tris[:, [0, 2, 1]]; fn = -fn
NN = np.zeros_like(NP); [np.add.at(NN, tris[:, k], fn) for k in range(3)]; NN /= np.maximum(np.linalg.norm(NN, axis=1), 1e-12)[:, None]
used = np.unique(tris); remap = -np.ones(len(NP), int); remap[used] = np.arange(len(used)); NP = NP[used]; NN = NN[used]; tris = remap[tris]
print('panel vertices', len(NP), 'triangles', len(tris))

# the sheet's paint: one block of the cape's own blue (its median round the hole, times SHADE) in an empty corner
# of the texture (no triangle within PADB texels, so mipmaps keep it pure)
SZ, PADB = 8, 24
own = np.zeros((TH_, TW_), bool)
for f in np.nonzero(live)[0]:
    uvt = U[I[f]] * [TW_, TH_] - 0.5; x0, y0 = np.floor(uvt.min(0)).astype(int); x1, y1 = np.ceil(uvt.max(0)).astype(int)
    own[max(0, y0):min(TH_, y1 + 1), max(0, x0):min(TW_, x1 + 1)] = True  # the triangle's box: enough to keep clear of it
cnt = np.pad(own, PADB).astype(np.int32).cumsum(0).cumsum(1); k2 = SZ + 2 * PADB
blk = cnt[k2:, k2:] - cnt[:-k2, k2:] - cnt[k2:, :-k2] + cnt[:-k2, :-k2]
ys_, xs_ = np.nonzero(blk == 0); assert len(ys_), 'no empty block in the texture'
BY, BX = ys_[len(ys_) // 2], xs_[len(xs_) // 2]
nearc = keep & cloth & (np.linalg.norm(P[I].mean(1) - gc.mean(0), axis=1) < 0.25)
cape_col = np.median(tx[nearc], 0) * float(os.environ.get('SHADE', '1'))
T2 = (T * 255).astype(np.uint8).copy(); T2[BY - PADB:BY + SZ + PADB, BX - PADB:BX + SZ + PADB] = np.clip(cape_col * 255, 0, 255).astype(np.uint8)
print('cape blue', np.round(cape_col, 3).tolist(), 'block at texel', (int(BX), int(BY)))
JP = subprocess.run(['magick', '-size', f'{TW_}x{TH_}', '-depth', '8', 'rgb:-', '-quality', '95', 'jpg:-'], input=T2.tobytes(), capture_output=True, check=True).stdout
# each new vertex copies the nearest vertex of the cloth left (skinning, colour, leaf flag)
cv = np.unique(I[keep & cloth].ravel())
from mathutils.kdtree import KDTree
kd = KDTree(len(cv))
for k, ix in enumerate(cv): kd.insert(Vector(P[ix]), k)
kd.balance()
src = np.array([cv[kd.find(Vector(p))[1]] for p in NP])
old_n = len(P)
I2 = np.concatenate([I[~gone], tris + old_n])
NB = bytearray(BIN) + b'\0' * (-len(BIN) % 4)
uv = np.array([(BX + 4.5) / TW_, (BY + 4.5) / TH_])
for name, ai in list(attrs.items()):
    a = J['accessors'][ai]; x = acc(ai); add = x[src].copy()
    if name == 'POSITION': add = NP.astype(x.dtype)
    if name == 'NORMAL': add = NN.astype(x.dtype)
    if name == 'TEXCOORD_0': add = np.tile(uv, (len(NP), 1)).astype(x.dtype)
    y = np.concatenate([x, add]); by_ = y.tobytes()
    J['bufferViews'].append({'buffer': 0, 'byteOffset': len(NB), 'byteLength': len(by_)}); NB += by_ + b'\0' * (-len(by_) % 4)
    na = {k: v for k, v in a.items() if k not in ('bufferView', 'byteOffset', 'count', 'min', 'max', 'sparse')}
    na.update(bufferView=len(J['bufferViews']) - 1, count=len(y))
    if name == 'POSITION': na['min'] = y.min(0).tolist(); na['max'] = y.max(0).tolist()
    J['accessors'].append(na); attrs[name] = len(J['accessors']) - 1
ia = J['accessors'][pr['indices']]; idt = DT[ia['componentType']]
if I2.max() > np.iinfo(idt).max: idt = np.uint32; ia['componentType'] = 5125
by_ = I2.astype(idt).ravel().tobytes()
J['bufferViews'].append({'buffer': 0, 'byteOffset': len(NB), 'byteLength': len(by_), 'target': 34963}); NB += by_ + b'\0' * (-len(by_) % 4)
ia.pop('byteOffset', None); ia['bufferView'] = len(J['bufferViews']) - 1; ia['count'] = int(I2.size)
J['bufferViews'].append({'buffer': 0, 'byteOffset': len(NB), 'byteLength': len(JP)}); NB += JP + b'\0' * (-len(JP) % 4)
img['bufferView'] = len(J['bufferViews']) - 1
J['buffers'][0]['byteLength'] = len(NB)
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(A[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(NB)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(NB), 0x004E4942) + bytes(NB))
print('faces dropped', int(gone.sum()), 'wrote', A[2])
