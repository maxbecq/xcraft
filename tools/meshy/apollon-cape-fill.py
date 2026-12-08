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
    surface where there is one under it; behind him it is held inside a cone hanging from the band (CONE_*), so its
    free top edge slopes in to the band instead of standing off his back.
Then (the user, same day: "des trous dans le pan de cape sur le côté droit ... réparer et adoucir la forme"):
  - small closed holes in the cloth round his upper back are fanned shut (HOLE_MAX);
  - the cloth of his upper back (SOFT_Y) is pulled into the same cone and softened (Laplace, held where it meets skin,
    the band or the cape lower down), so the boxy corner behind his shoulders rounds off;
  - the cape's free edge there (EDGE_Y) is smoothed along itself, at most EDGE_CAP, closing its notches and slits;
  - cloth faces of the upper cape painted within BLEED texels of marble read the blue block (they showed as pale
    specks, like holes, at a distance), if their own paint is mostly blue already;
  - the middle of his back under the cape (UNDER_*) reads the blue block too: through the gap under his right arm
    it showed as a dark grey hole, now it reads as the cape's lining ("bouche-le").
Then (08/12: "adoucir encore la forme inutilement complexe du passage de la cape sur l'épaule gauche"): the cloth over
his left shoulder is softened (LSH_*) and painted plain blue, so its many small facets no longer show.
Then (08/12: "c'était l'autre épaule", "retire la petite pointe"): his right shoulder gets the same pass (RSH_*),
cloth found under the marble there is pushed out of it, marble faces poking through the cloth read the blue, and on
both shoulders vertices standing out from their neighbours in spikes (SPIKE_K) go back among them.
Then (08/12: "la cape manque de volume sur l'épaule droite ... boa aplati"): a flattened tube (BOA_*) is laid over
his right shoulder, from the band on his chest to the cape on his back.
Then (08/12: "l'aplatir un peu plus vers le bas ... biseaute et se fonde plus doucement ... en s'élargissant"): its
sides fall and are laid onto the surface under it, and it thins and widens towards both ends.
Then (08/12: "retire les pointes du cou et améliore la jonction avec le dos"): it is lifted out of what it crosses
by BOA_LIFT at most (bigger lifts made those points), and towards its ends its whole section lies on the band and the
cape (BOA_ENDHUG).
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
# its top edge is free (Meshy's bunched cloth ended there, short of the band): behind him the sheet is kept inside a
# cone hanging from the band, radius from his neck's axis at most CONE_R at CONE_Y and CONE_K more per metre down
# (full within CONE_A degrees of straight behind, fading out over 20 more), so it slopes in to the band
CA, CR, CY, CK = envf('CONE_A', '55'), envf('CONE_R', '0.12'), envf('CONE_Y', '1.50'), envf('CONE_K', '0.5')
def cone(X_, mask):
    av = np.degrees(np.arctan2(X_[:, 0] - AX[0], X_[:, 2] - AX[1]) % (2 * np.pi)); rv_ = np.hypot(X_[:, 0] - AX[0], X_[:, 2] - AX[1])
    fa = np.clip((CA + 20 - np.abs(av - 180)) / 20, 0, 1); cap = CR + CK * np.maximum(CY - X_[:, 1], 0)
    ex = np.where(mask, np.maximum(rv_ - cap, 0) * fa, 0); sc_ = (rv_ - ex) / np.maximum(rv_, 1e-9)
    X_[:, 0] = AX[0] + (X_[:, 0] - AX[0]) * sc_; X_[:, 2] = AX[1] + (X_[:, 2] - AX[1]) * sc_
    return int((ex > 1e-4).sum()), float(ex.max())
print('panel pulled into the cone', cone(X, ~isrim))
for _ in range(200):  # and smoothed again after it, rim held
    acc_ = np.zeros((len(free), 3)); np.add.at(acc_, ri, X[ci]); X[free] = 0.5 * X[free] + 0.5 * acc_ / cn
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

# small holes left in the cloth round his upper back and sides are closed, then that cloth is softened: plain
# Laplace steps (SOFT_IT, SOFT_LAM) on the cape's welded vertices there, held where they meet anything else (skin,
# the band round his neck, the cape lower down) and easing in over SOFT_RING rings, so hard corners round off
f2 = lambda k, d: tuple(map(float, os.environ.get(k, d).split(',')))
SY0, SY1 = f2('SOFT_Y', '1.28,1.56'); SZ_ = envf('SOFT_Z', '0.06'); SIT = int(envf('SOFT_IT', '30')); SLAM = envf('SOFT_LAM', '0.5')
SRING = int(envf('SOFT_RING', '4')); HOLE_MAX = envf('HOLE_MAX', '0.35')
old_n = len(P)
def weld(X_):
    _, w_ = np.unique(np.round(X_ * 1e5).astype(np.int64), axis=0, return_inverse=True); return w_.ravel()
def region(PA, IA, clA):
    cA = PA[IA].mean(1); rA = np.hypot(cA[:, 0] - AX[0], cA[:, 2] - AX[1])
    band = (cA[:, 1] > 1.40) & (rA < 0.17)
    return clA & (cA[:, 1] > SY0) & (cA[:, 1] < SY1) & (cA[:, 2] < AX[1] + SZ_) & ~band
PA = np.r_[P, NP]; IA = np.r_[I[keep], tris + old_n]; clA = np.r_[cloth[keep], np.ones(len(tris), bool)]
wA = weld(PA); TA = wA[IA]; WPA = np.zeros((wA.max() + 1, 3)); WPA[wA] = PA
E = np.sort(np.r_[TA[:, [0, 1]], TA[:, [1, 2]], TA[:, [2, 0]]], 1); ue, ce = np.unique(E, axis=0, return_counts=True); oe = ue[ce == 1]
m_ = WPA[oe].mean(1); oe = oe[(m_[:, 1] > SY0) & (m_[:, 1] < SY1) & (m_[:, 2] < AX[1] + SZ_)]
from collections import defaultdict
adj = defaultdict(list)
for a_, c_ in oe: adj[a_].append(c_); adj[c_].append(a_)
seen = set(); filled = 0; newP = []; newT = []
for v0 in list(adj):
    if v0 in seen: continue
    comp, st = [], [v0]
    while st:
        x_ = st.pop()
        if x_ in seen: continue
        seen.add(x_); comp.append(x_); st += adj[x_]
    if any(len(adj[x_]) != 2 for x_ in comp) or len(comp) < 3: continue
    loop = [comp[0]]; prev = None
    while True:
        nx = [y_ for y_ in adj[loop[-1]] if y_ != prev][0]
        if nx == loop[0]: break
        prev = loop[-1]; loop.append(nx)
    if len(loop) != len(comp): continue
    q = WPA[loop]; per = np.linalg.norm(q - np.roll(q, -1, 0), axis=1).sum()
    if per > HOLE_MAX: continue
    base = len(NP) + len(newP); newP += list(q) + [q.mean(0)]; k_ = len(loop)
    t_ = np.array([[base + i, base + (i + 1) % k_, base + k_] for i in range(k_)])
    n_ = np.cross(q[(np.arange(k_) + 1) % k_] - q, q.mean(0) - q).sum(0); o_ = q.mean(0) - [AX[0], q.mean(0)[1], AX[1]]
    newT += list(t_ if n_ @ o_ > 0 else t_[:, [1, 0, 2]]); filled += 1
if newP:
    NP = np.r_[NP, np.array(newP)]; tris = np.r_[tris, np.array(newT)]
print('small holes closed', filled, 'new faces', len(newT))
PA = np.r_[P, NP]; IA = np.r_[I[keep], tris + old_n]; clA = np.r_[cloth[keep], np.ones(len(tris), bool)]
wA = weld(PA); TA = wA[IA]; NWA = wA.max() + 1; WPA = np.zeros((NWA, 3)); WPA[wA] = PA
reg = region(PA, IA, clA)
inreg = np.zeros(NWA, bool); inreg[TA[reg].ravel()] = True; pin = np.zeros(NWA, bool); pin[TA[~reg].ravel()] = True
mv = inreg & ~pin
E = np.r_[TA[reg][:, [0, 1]], TA[reg][:, [1, 2]], TA[reg][:, [2, 0]]]; E = np.unique(np.sort(E, 1), axis=0)
ring = np.where(pin, 0, 10 ** 6)
for d in range(1, SRING + 1):
    nb_ = np.zeros(NWA, bool); nb_[E[ring[E[:, 0]] == d - 1, 1]] = True; nb_[E[ring[E[:, 1]] == d - 1, 0]] = True
    ring = np.where(nb_ & (ring > d), d, ring)
wgt = np.where(mv, np.clip(ring / SRING, 0, 1), 0.0) * SLAM
deg = np.bincount(E.ravel(), minlength=NWA).astype(float)
X_ = WPA.copy()
print('cloth pulled into the cone', cone(X_, inreg & ~pin))
# the cape's own free edge there (torn into notches and slits by Meshy) is smoothed along itself only: each of its
# vertices moves towards its two neighbours on the edge, so notches close up instead of the edge shrinking inwards
EY0, EY1 = f2('EDGE_Y', '1.0,1.56')
cA_ = PA[IA].mean(1); eF = clA & (cA_[:, 1] > EY0) & (cA_[:, 1] < EY1) & (cA_[:, 2] < AX[1] + SZ_)
inE = np.zeros(NWA, bool); inE[TA[eF].ravel()] = True; onskin = np.zeros(NWA, bool); onskin[TA[~clA].ravel()] = True
EA = np.sort(np.r_[TA[:, [0, 1]], TA[:, [1, 2]], TA[:, [2, 0]]], 1); ua, ca = np.unique(EA, axis=0, return_counts=True)
BE = ua[(ca == 1) & inE[ua[:, 0]] & inE[ua[:, 1]]]; bdeg = np.bincount(BE.ravel(), minlength=NWA)
onb = bdeg > 0; bmv = (bdeg == 2) & ~onskin
wgt = np.where(onb, np.where(bmv, SLAM, 0.0), wgt)
print('free edge vertices smoothed', int(bmv.sum()))
for _ in range(SIT):
    s_ = np.zeros_like(X_); np.add.at(s_, E[:, 0], X_[E[:, 1]]); np.add.at(s_, E[:, 1], X_[E[:, 0]])
    avg = s_ / np.maximum(deg, 1)[:, None]
    sb = np.zeros_like(X_); np.add.at(sb, BE[:, 0], X_[BE[:, 1]]); np.add.at(sb, BE[:, 1], X_[BE[:, 0]])
    avg[onb] = np.where(bmv[onb, None], sb[onb] / np.maximum(bdeg[onb], 1)[:, None], X_[onb])
    X_ += wgt[:, None] * (avg - X_)
ECAP = envf('EDGE_CAP', '0.025')  # the free edge moves at most this far: notches close, the edge's course stays
dv = X_ - WPA; nd = np.linalg.norm(dv, axis=1); cl = onb & (nd > ECAP); X_[cl] = WPA[cl] + dv[cl] * (ECAP / nd[cl])[:, None]
d_ = np.linalg.norm(X_ - WPA, axis=1); print('softened vertices', int(mv.sum()), 'moved max', round(float(d_.max()), 4), 'mean', round(float(d_[mv].mean()), 4))
# the user (08/12): "adoucir encore la forme inutilement complexe du passage de la cape sur l'épaule gauche". The
# cloth over his left shoulder (LSH_X, LSH_Y) is softened the same way, held where it meets anything else and along
# its free edge (moving that edge made spikes)
LX = envf('LSH_X', '0.14'); LY0, LY1 = f2('LSH_Y', '1.28,1.62'); LIT = int(envf('LSH_IT', '300')); LRING = int(envf('LSH_RING', '2'))
# the user (08/12, again): "c'était l'autre épaule que je voulais que tu traites": his right shoulder (x < RSH_X),
# where the cloth stands up in spikes, gets the same pass
RX = envf('RSH_X', '-0.02'); RSY0, RSY1 = f2('RSH_Y', '1.28,1.62')
cA2 = X_[TA].mean(1); shreg = []
for nm, ew, ecap, sreg in (('left', envf('LSH_EDGE', '0'), ECAP, clA & (cA2[:, 0] > LX) & (cA2[:, 1] > LY0) & (cA2[:, 1] < LY1)),
                 ('right', envf('RSH_EDGE', '1'), envf('RSH_CAP', '0.04'), clA & (cA2[:, 0] < RX) & (cA2[:, 1] > RSY0) & (cA2[:, 1] < RSY1)),):
    shreg.append(sreg)
    inl = np.zeros(NWA, bool); inl[TA[sreg].ravel()] = True; pinl = np.zeros(NWA, bool); pinl[TA[~sreg].ravel()] = True
    El = np.unique(np.sort(np.r_[TA[sreg][:, [0, 1]], TA[sreg][:, [1, 2]], TA[sreg][:, [2, 0]]], 1), axis=0)
    rl = np.where(pinl, 0, 10 ** 6)
    for d in range(1, LRING + 1):
        nb_ = np.zeros(NWA, bool); nb_[El[rl[El[:, 0]] == d - 1, 1]] = True; nb_[El[rl[El[:, 1]] == d - 1, 0]] = True
        rl = np.where(nb_ & (rl > d), d, rl)
    Bl = ua[(ca == 1) & inl[ua[:, 0]] & inl[ua[:, 1]]]; bdl = np.bincount(Bl.ravel(), minlength=NWA); onbl = bdl > 0
    wl = np.where(inl & ~pinl, np.clip(rl / LRING, 0, 1), 0.0) * SLAM; wl = np.where(onbl, np.where((bdl == 2) & ~pinl, SLAM * ew, 0.0), wl)  # left: its free edge stays put; right: its spiky edge is smoothed along itself
    dgl = np.bincount(El.ravel(), minlength=NWA).astype(float); X0l = X_.copy()
    # right: Meshy's cloth there runs in and out of the marble of his shoulder, which shows through it in white shards;
    # between rounds of softening, cloth found under the marble goes RSH_GAP outside it (at most RSH_PUSH a round)
    rounds = int(envf('RSH_ROUNDS', '4')) if nm == 'right' else 1; pushed_ = 0
    for it in range(LIT):
        if nm == 'right' and it % (LIT // rounds) == 0:
            sk = np.nonzero(~clA)[0]; tsk = BVHTree.FromPolygons([Vector(p) for p in X_], [tuple(map(int, TA[k])) for k in sk])
            fnc = np.cross(X_[TA[sreg][:, 1]] - X_[TA[sreg][:, 0]], X_[TA[sreg][:, 2]] - X_[TA[sreg][:, 0]]); vn = np.zeros_like(X_)
            for k in range(3): np.add.at(vn, TA[sreg][:, k], fnc)
            vn /= np.maximum(np.linalg.norm(vn, axis=1), 1e-12)[:, None]; C_ = np.array([AX[0] - 0.13, 1.36, AX[1]])
            vn *= np.where(((X_ - C_) * vn).sum(1) < 0, -1, 1)[:, None]
            GAP, PUSH, R0 = envf('RSH_GAP', '0.006'), envf('RSH_PUSH', '0.03'), 0.08
            for v in np.nonzero(inl & ~pinl)[0]:
                h = tsk.ray_cast(Vector((X_[v] + vn[v] * R0).tolist()), Vector((-vn[v]).tolist()), R0 + 0.03)
                if h[0] is not None and h[3] < R0 + GAP: X_[v] += vn[v] * min(R0 + GAP - h[3], PUSH); pushed_ += 1
        s_ = np.zeros_like(X_); np.add.at(s_, El[:, 0], X_[El[:, 1]]); np.add.at(s_, El[:, 1], X_[El[:, 0]])
        avg = s_ / np.maximum(dgl, 1)[:, None]
        sb = np.zeros_like(X_); np.add.at(sb, Bl[:, 0], X_[Bl[:, 1]]); np.add.at(sb, Bl[:, 1], X_[Bl[:, 0]])
        avg[onbl] = sb[onbl] / np.maximum(bdl[onbl], 1)[:, None]
        X_ += wl[:, None] * (avg - X_)
    dvl = X_ - X0l; ndl = np.linalg.norm(dvl, axis=1); cl_ = onbl & (ndl > ecap); X_[cl_] = X0l[cl_] + dvl[cl_] * (ecap / ndl[cl_])[:, None]
    # spikes (the user, 08/12: "retire la petite pointe près du cou"): a vertex standing further than SPIKE_K times
    # its mean edge length from the middle of its neighbours goes to that middle
    spk = 0
    for _ in range(3):
        s_ = np.zeros_like(X_); np.add.at(s_, El[:, 0], X_[El[:, 1]]); np.add.at(s_, El[:, 1], X_[El[:, 0]]); mid = s_ / np.maximum(dgl, 1)[:, None]
        le = np.linalg.norm(X_[El[:, 0]] - X_[El[:, 1]], axis=1); ml = np.zeros(NWA); np.add.at(ml, El[:, 0], le); np.add.at(ml, El[:, 1], le); ml /= np.maximum(dgl, 1)
        sp = inl & ~pinl & (np.linalg.norm(mid - X_, axis=1) > envf('SPIKE_K', '0.4') * ml); X_[sp] = mid[sp]; spk += int(sp.sum())
    print(nm, 'shoulder spikes flattened', spk)
    print(nm, 'shoulder softened', int((wl > 0).sum()), 'pushed out of the marble', pushed_, 'moved max', round(float(np.linalg.norm(X_ - X0l, axis=1).max()), 4))
lreg = shreg[0] | shreg[1]
d_ = np.linalg.norm(X_ - WPA, axis=1)
PA = X_[wA]; PMOD = PA[:old_n]; NP = PA[old_n:]
fnA = np.cross(PA[IA[:, 1]] - PA[IA[:, 0]], PA[IA[:, 2]] - PA[IA[:, 0]]); WN = np.zeros((NWA, 3))
for k in range(3): np.add.at(WN, TA[:, k], fnA)
WN /= np.maximum(np.linalg.norm(WN, axis=1), 1e-12)[:, None]
movedv = (d_ > 1e-7)[wA[:old_n]]; NOLD = WN[wA[:old_n]]
NN = WN[wA[old_n:]]
# the user (08/12): "la cape manque de volume sur l'épaule droite ... recréer une forme du type boa aplati qui joigne
# la cape sur le devant et celle dans le dos" (the marble point by his neck shows the height it should reach). A
# flattened tube runs over his right shoulder through BOA_PTS (glTF x,y,z; a Catmull-Rom curve from inside the band on
# his chest to inside the cape on his back), BOA_W wide and BOA_T thick (half sizes), its ends tapering into them
if envf('BOA', '1'):
    CP = np.array(json.loads(os.environ.get('BOA_PTS', '[[0.03,1.50,0.085],[-0.05,1.525,0.06],[-0.10,1.55,0.0],[-0.12,1.555,-0.06],[-0.10,1.52,-0.12],[-0.06,1.46,-0.17],[-0.02,1.39,-0.19]]')))
    BW, BT, NS, NR = envf('BOA_W', '0.058'), envf('BOA_T', '0.024'), int(envf('BOA_N', '80')), int(envf('BOA_R', '20'))
    SC_ = np.array(json.loads(os.environ.get('BOA_C', '[-0.10,1.38,-0.05]')))
    G = np.r_[[2 * CP[0] - CP[1]], CP, [2 * CP[-1] - CP[-2]]]; pts = []
    for k in range(1, len(G) - 2):
        for t in np.linspace(0, 1, 16, endpoint=False):
            p0, p1, p2, p3 = G[k - 1:k + 3]
            pts.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    pts.append(CP[-1]); pts = np.array(pts)
    sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; su = np.linspace(0, sl[-1], NS)
    C_ = np.stack([np.interp(su, sl, pts[:, k]) for k in range(3)], 1)
    Tg = np.gradient(C_, axis=0); Tg /= np.linalg.norm(Tg, axis=1)[:, None]
    Nn = C_ - SC_; Nn -= (Nn * Tg).sum(1)[:, None] * Tg; Nn /= np.linalg.norm(Nn, axis=1)[:, None]; Bn = np.cross(Tg, Nn)
    # laid on him: each section's centre goes along its normal to BOA_SINK times its thickness above the outermost
    # surface under it (the cloth left there or his marble), across its width; then smoothed along the tube
    tall = BVHTree.FromPolygons([Vector(p) for p in PA], [tuple(map(int, f)) for f in IA])
    off = np.full(NS, np.nan)
    for i in range(NS):
        hs = [h[0] for w_ in np.linspace(-BW, BW, 7) if (h := tall.ray_cast(Vector((C_[i] + Bn[i] * w_ + Nn[i] * 0.3).tolist()), Vector((-Nn[i]).tolist()), 0.6))[0] is not None]
        hs = [o_ for h in hs if abs(o_ := float((np.array(h) - C_[i]) @ Nn[i])) < envf('BOA_OFFMAX', '0.08')]  # not his chin or hair, by the neck
        if hs: off[i] = max(hs)
    ok_ = ~np.isnan(off); off = np.interp(np.arange(NS), np.nonzero(ok_)[0], off[ok_])
    for _ in range(int(envf('BOA_SM', '30'))): off[1:-1] = 0.5 * off[1:-1] + 0.25 * (off[:-2] + off[2:])
    u_ = su / su[-1]; TAP = envf('BOA_TAPER', '0.3')
    tr = np.clip(np.minimum(u_, 1 - u_) / TAP, 0, 1); tr = tr * tr * (3 - 2 * tr)
    # the user (08/12): "biseaute et se fonde plus doucement dans les formes existantes, en s'élargissant": towards its
    # ends it thins to almost nothing (tt) and widens (tw, up to 1 + BOA_WIDEN), lying on the band and the cape
    tt = envf('BOA_TMIN', '0.03') + (1 - envf('BOA_TMIN', '0.03')) * tr; tw = 1 + envf('BOA_WIDEN', '0.6') * (1 - tr); ta = tt
    C_ = C_ + Nn * (off + BT * tt * envf('BOA_SINK', '0.6'))[:, None]
    ph = np.linspace(0, 2 * np.pi, NR, endpoint=False)
    # flattened downwards ("l'aplatir un peu plus vers le bas"): its sides fall by BOA_DROOP towards him, a cloth laid
    # over the shoulder rather than a round tube
    cph, sph = np.cos(ph)[None, :, None], np.sin(ph)[None, :, None]; DR = envf('BOA_DROOP', '0.03')
    # the user (08/12): "il y a un trou entre le boa et le haut de l'épaule", "seulement le bord du haut": its edge on
    # the neck's side reaches BOA_INNER further towards the neck (most in the middle, none at its ends); it is not raised
    ins = np.sign(((np.array([0.0, 0.0, -0.02]) - C_) * [1, 0, 1] * Bn).sum(1))  # +1 where +Bn points to his neck
    cin = cph * (1 + envf('BOA_INNER', '0.6') * tr[:, None, None] * (cph * ins[:, None, None] > 0))
    BV = (C_[:, None] + Bn[:, None] * (BW * tw)[:, None, None] * cin + Nn[:, None] * ((BT * tt)[:, None, None] * sph - (DR * tw)[:, None, None] * cph ** 2)).reshape(-1, 3)
    # and laid onto what lies under it: each point goes down towards that surface by (1 - sin)/2 of its height above it
    # (the underside and the sides hug it, so its edges taper onto him) and never stays below BOA_GAP over it
    BV0 = BV.copy(); GE = envf('BOA_GAP_END', '0.003'); GPv = np.repeat(GE + (envf('BOA_GAP', '0.004') - GE) * tr, NR); sw = np.tile(((1 - np.sin(ph)) / 2) ** envf('BOA_HUG', '1'), NS); trr = np.repeat(tr, NR); sw = sw + (1 - sw) * (1 - trr) ** envf('BOA_ENDHUG', '1'); nr_ = np.repeat(Nn, NR, axis=0); hugged = 0
    for k in range(len(BV)):
        h = tall.ray_cast(Vector((BV[k] + nr_[k] * 0.15).tolist()), Vector((-nr_[k]).tolist()), 0.4)
        if h[0] is None: continue
        d = float((BV[k] - np.array(h[0])) @ nr_[k])
        if abs(d) > envf('BOA_REACH', '0.06'): continue  # something else (his chin, the far side): not the surface under it
        GP = GPv[k]
        if d > GP: BV[k] -= nr_[k] * (d - GP) * sw[k]; hugged += 1
        else: BV[k] += nr_[k] * min(GP - d, envf('BOA_LIFT', '0.003'))  # lifted out of what it crosses, a little only: a big lift made points by his neck
    print('boa points laid onto him', hugged)
    # that move is then smoothed on the tube's grid (BOA_SMOOTH steps), so it does not copy the bumps of the old cloth
    # under it, and the tube is lifted again wherever that let the surface come through
    G3 = (BV - BV0).reshape(NS, NR, 3)
    for _ in range(int(envf('BOA_SMOOTH', '25'))):
        av = 0.25 * (np.roll(G3, 1, 1) + np.roll(G3, -1, 1)); av[1:-1] += 0.25 * (G3[:-2] + G3[2:]); av[[0, -1]] += 0.5 * G3[[0, -1]]
        G3 = 0.5 * G3 + 0.5 * av
    BV = BV0 + G3.reshape(-1, 3)
    for k in range(len(BV)):
        h = tall.ray_cast(Vector((BV[k] + nr_[k] * 0.15).tolist()), Vector((-nr_[k]).tolist()), 0.4)
        if h[0] is None: continue
        d = float((BV[k] - np.array(h[0])) @ nr_[k])
        if -envf('BOA_REACH', '0.06') < d < GPv[k]: BV[k] += nr_[k] * min(GPv[k] - d, envf('BOA_LIFT', '0.003'))
    BTr = []
    for i in range(NS - 1):
        for j in range(NR):
            a_, b_, c_, d_ = i * NR + j, i * NR + (j + 1) % NR, (i + 1) * NR + j, (i + 1) * NR + (j + 1) % NR
            BTr += [(a_, b_, d_), (a_, d_, c_)]
    BV = np.r_[BV, C_[[0, -1]]]; e0, e1 = len(BV) - 2, len(BV) - 1
    for j in range(NR): BTr += [(e0, (j + 1) % NR, j), (e1, (NS - 1) * NR + j, (NS - 1) * NR + (j + 1) % NR)]
    BTr = np.array(BTr)
    fb = np.cross(BV[BTr[:, 1]] - BV[BTr[:, 0]], BV[BTr[:, 2]] - BV[BTr[:, 0]]); cen = BV[BTr].mean(1)
    near = C_[np.clip(np.round(np.argmin(np.linalg.norm(cen[:, None] - C_[None], axis=2), axis=1)), 0, NS - 1)]
    if ((fb * (cen - near)).sum(1) < 0).mean() > 0.5: BTr = BTr[:, [0, 2, 1]]; fb = -fb
    BNv = np.zeros_like(BV)
    for k in range(3): np.add.at(BNv, BTr[:, k], fb)
    BNv /= np.maximum(np.linalg.norm(BNv, axis=1), 1e-12)[:, None]
    BOA0, BOAC = len(NP), np.r_[np.repeat(C_, NR, axis=0), C_[[0, -1]]]  # where it starts in NP; each vertex's ring centre (for its skin)
    tris = np.r_[tris, BTr + len(NP)]; NP = np.r_[NP, BV]; NN = np.r_[NN, BNv]
    print('boa over his right shoulder', len(BV), 'vertices', len(BTr), 'triangles, length', round(float(su[-1]), 3))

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
# the user (08/12): the boa "est détaché du dos et rencontre même le bouclier": copied from the nearest cloth, its skin
# mixed the arm's, the hips' and the shoulder's from one vertex to the next, and in his poses its back stood off him.
# Its rings take instead the mean skin of the BOA_SK vertices of his body nearest their centre, smoothed along it
# (BOA_SKS steps): the boa moves as one piece with the back and chest under it
BSK = {}
if envf('BOA', '1') and 'JOINTS_0' in attrs:
    Jo, Wo = acc(attrs['JOINTS_0']).astype(int), acc(attrs['WEIGHTS_0']).astype(float); wct = J['accessors'][attrs['WEIGHTS_0']]['componentType']
    Wo = Wo / Wo.sum(1, keepdims=True)
    jn = [J['nodes'][j]['name'] for j in J['skins'][0]['joints']]; hj = np.array(['head' in x.lower() for x in jn])
    body = np.unique(I[keep & ~cloth].ravel()); body = body[(Wo[body] * hj[Jo[body]]).sum(1) < 0.2]  # not his head's: the boa must not turn with it
    kb = KDTree(len(body))
    for k, ix in enumerate(body): kb.insert(Vector(P[ix]), k)
    kb.balance(); NJ = int(Jo.max()) + 1; K = int(envf('BOA_SK', '24'))
    rings = np.r_[BOAC[:-2:NR], BOAC[-2:]]; D = np.zeros((len(rings), NJ))
    for r, c in enumerate(rings):
        for _, ix, _ in kb.find_n(Vector(c.tolist()), K): np.add.at(D[r], Jo[body[ix]], Wo[body[ix]])
    D /= D.sum(1, keepdims=True)
    for _ in range(int(envf('BOA_SKS', '20'))): D[1:NS - 1] = 0.5 * D[1:NS - 1] + 0.25 * (D[:NS - 2] + D[2:NS])
    D[NS], D[NS + 1] = D[0], D[NS - 1]
    top = np.argsort(-D, 1)[:, :4]; tw_ = np.take_along_axis(D, top, 1); tw_ /= tw_.sum(1, keepdims=True)
    per = np.r_[np.repeat(np.arange(NS), NR), NS, NS + 1]
    BSK = {'JOINTS_0': top[per], 'WEIGHTS_0': tw_[per] * {5126: 1, 5121: 255, 5123: 65535}[wct]}
    if wct != 5126: BSK['WEIGHTS_0'] = np.round(BSK['WEIGHTS_0'])
    print('boa skin from his body', [(J['nodes'][J['skins'][0]['joints'][j]]['name'], round(float(w), 2)) for j, w in zip(top[NS // 2], tw_[NS // 2])])
# cloth faces of the upper cape whose paint lies within BLEED texels of marble: at a distance the GPU's mipmaps blend
# that marble in and they show as pale specks (like holes) in the blue. They read the blue block instead, on copies
# of their vertices (so the faces round them keep their paint)
BLEED = int(envf('BLEED', '4')); RY0, RY1 = f2('BLEED_Y', '0.95,1.62')
wd = ~((T[..., 2] > T[..., 0] * 1.4) & (T[..., 2] > 0.15))
for _ in range(BLEED): wd = wd | np.roll(wd, 1, 0) | np.roll(wd, -1, 0) | np.roll(wd, 1, 1) | np.roll(wd, -1, 1)
def texels(f):
    uvt = U[I[f]] * [TW_, TH_] - 0.5; x0, y0 = np.floor(uvt.min(0)).astype(int); x1, y1 = np.ceil(uvt.max(0)).astype(int)
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); q = np.stack([xs.ravel(), ys.ravel()], 1).astype(float)
    M = np.array([uvt[1] - uvt[0], uvt[2] - uvt[0]]).T
    if abs(np.linalg.det(M)) < 1e-9: return np.clip(q[:, 1].astype(int), 0, TH_ - 1), np.clip(q[:, 0].astype(int), 0, TW_ - 1)
    l = (q - uvt[0]) @ np.linalg.inv(M).T; ok = (l[:, 0] >= -0.05) & (l[:, 1] >= -0.05) & (l.sum(1) <= 1.05)
    return np.clip(q[ok, 1].astype(int), 0, TH_ - 1), np.clip(q[ok, 0].astype(int), 0, TW_ - 1)
cand = np.nonzero(keep & cloth & (c3[:, 1] > RY0) & (c3[:, 1] < RY1))[0]
blue_t = (T[..., 2] > T[..., 0] * 1.4) & (T[..., 2] > 0.15)
risky = np.array([f for f in cand if wd[texels(f)].any() and blue_t[texels(f)].mean() > 0.6], int)  # mostly blue already
# the middle of his back under the cape (marble facing backwards, cloth right behind it within UNDER_D) is never meant to be seen;
# through the gap between the cape and his right side it showed as a dark grey hole. It reads the cape's blue, so the
# gap reads as the cape's lining
UY0, UY1 = f2('UNDER_Y', '1.16,1.55'); UD = envf('UNDER_D', '0.15')
fnn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); fnn /= np.maximum(np.linalg.norm(fnn, axis=1), 1e-12)[:, None]
cf = np.nonzero(keep & cloth)[0]; tcl = BVHTree.FromPolygons([Vector(p) for p in PMOD], [tuple(map(int, I[k])) for k in cf])
und = []
UX, UN = envf('UNDER_X', '0.12'), envf('UNDER_N', '-0.7')  # middle of his back only, facing straight back
for f in np.nonzero(keep & ~cloth & (c3[:, 1] > UY0) & (c3[:, 1] < UY1) & (fnn[:, 2] < UN) & (np.abs(c3[:, 0] - AX[0]) < UX))[0]:
    h = tcl.ray_cast(Vector(PMOD[I[f]].mean(0).tolist()), Vector((0, 0, -1)), UD)
    if h[0] is not None: und.append(f)
print('his back under the cape painted blue', len(und))
risky = np.unique(np.r_[risky, np.array(und, int)])
# and the cloth over his left shoulder: Meshy's paint there (and the per-face refill of the band's edges) gives each
# small facet its own shade, which is most of what made it look complicated; plain blue lets its shape show smooth
lsf = np.nonzero(keep)[0][np.nonzero(lreg[:int(keep.sum())])[0]] if envf('LSH_PLAIN', '1') else np.zeros(0, int)
print('shoulder cloth painted plain', len(lsf))
risky = np.unique(np.r_[risky, lsf])
# round his right shoulder the marble of his shoulder pokes through the cloth in white shards: marble faces there
# with the cloth within RSH_THR of them, along their normal either way, read the cape's blue
fpm = np.cross(PMOD[I[:, 1]] - PMOD[I[:, 0]], PMOD[I[:, 2]] - PMOD[I[:, 0]]); fpm /= np.maximum(np.linalg.norm(fpm, axis=1), 1e-12)[:, None]
cpm = PMOD[I].mean(1); RTH = envf('RSH_THR', '0.06'); thr = []
for f in np.nonzero(keep & ~cloth & (cpm[:, 0] < RX) & (cpm[:, 1] > RSY0) & (cpm[:, 1] < RSY1))[0]:
    o = Vector(cpm[f].tolist()); n_ = Vector(fpm[f].tolist())
    if any(tcl.ray_cast(o + d_ * 1e-4, d_, RTH)[0] is not None for d_ in (n_, -n_)): thr.append(f)
print('right shoulder marble through the cloth painted blue', len(thr))
risky = np.unique(np.r_[risky, np.array(thr, int)])
row_of = -np.ones(len(I), int); row_of[~gone] = np.arange(int((~gone).sum()))
Ik = I[~gone].copy(); dup_src = I[risky].ravel()
Ik[row_of[risky]] = (old_n + len(NP) + np.arange(len(dup_src))).reshape(-1, 3)
print('cloth faces near marble paint moved to the blue block', len(risky))
I2 = np.concatenate([Ik, tris + old_n])
NB = bytearray(BIN) + b'\0' * (-len(BIN) % 4)
uv = np.array([(BX + 4.5) / TW_, (BY + 4.5) / TH_])
for name, ai in list(attrs.items()):
    a = J['accessors'][ai]; x = acc(ai); add = x[src].copy()
    if name == 'POSITION': x = PMOD.astype(x.dtype); add = NP.astype(x.dtype)
    if name == 'NORMAL': x = x.copy(); x[movedv] = NOLD[movedv]; add = NN.astype(x.dtype)
    add = np.concatenate([add, x[dup_src]])
    if name == 'TEXCOORD_0': add = np.tile(uv, (len(add), 1)).astype(x.dtype)
    if name in BSK: add[BOA0:BOA0 + len(BOAC)] = BSK[name].astype(x.dtype)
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
