"""apollon-collar-tidy.py in.glb tex out.glb: his cloth round the neck and shoulders tidied by hand-set rules (v4 board).

The user (07/12, board v4: "Reprise Blender"): the top of the right shoulder jagged (d1, d4), the rim of the cape
with a step (b2), chips (b3) and marks at the collar (c1); clean edges wanted, true to the validated board. Meshy's
collar is layers of cloth folded into each other, with chips of marble caught between them. In the region round the
base of the neck (REGION: y range and the distance from the neck's axis):
  - chips: pieces of marble, or of cloth, joined to the rest by nothing but their own kind's faces and small, dropped;
  - the cloth's own vertices (on no marble face) smoothed (Laplacian over the welded mesh, SMOOTH passes), so its
    folds lie down instead of standing as shards;
  - the cloth's open rims (edges with one face) smoothed along themselves (RIM passes): a clean line, not teeth.
Marble vertices are never moved. Paint is read from `tex` (as apollon-blots-clean.py wrote it).

  blender -b --factory-startup --python tools/meshy/apollon-collar-tidy.py -- in.glb out.png out.glb
"""
import json, os, struct, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index('--') + 1:]
b = open(A[0], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n])
BIN = bytearray(b[20 + n + 8:20 + n + 8 + struct.unpack('<I', b[20 + n:24 + n])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def sp(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return a, o, a['count'] * NC[a['type']] * np.dtype(DT[a['componentType']]).itemsize
def acc(i):
    a, o, z = sp(i); return np.frombuffer(bytes(BIN[o:o + z]), DT[a['componentType']]).reshape(a['count'], -1).copy()
def put(i, x):
    a, o, z = sp(i); BIN[o:o + z] = x.astype(DT[a['componentType']]).ravel().tobytes()
pr = J['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(float); U = acc(pr['attributes']['TEXCOORD_0']).astype(float)
I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
im = bpy.data.images.load(A[1]); W, H = im.size; T = np.array(im.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3]

Y0, Y1 = map(float, os.environ.get('REGION_Y', '1.25,1.66').split(','))
RAD = float(os.environ.get('REGION_R', '0.45'))
SMOOTH, RIM = int(os.environ.get('SMOOTH', '0')), int(os.environ.get('RIM', '10'))
CHIP = int(os.environ.get('CHIP', '40'))
EARS = int(os.environ.get('EARS', '6'))

live = I[:, 0] != I[:, 1]
uvc = U[I].mean(1); tx = T[np.clip((uvc[:, 1] * H).astype(int), 0, H - 1), np.clip((uvc[:, 0] * W).astype(int), 0, W - 1)]
blue = (tx[:, 2] > tx[:, 0] * 1.4) & (tx[:, 2] > 0.15)
# the neck's axis: the middle of the marble between 1.62 and 1.68 high
c = P[I].mean(1)
nk = live & ~blue & (c[:, 1] > 1.62) & (c[:, 1] < 1.68)
ax = c[nk][:, [0, 2]].mean(0)
rr = np.hypot(c[:, 0] - ax[0], c[:, 2] - ax[1])
reg = live & (c[:, 1] > Y0) & (c[:, 1] < Y1) & (rr < RAD)
print('neck axis', np.round(ax, 3), 'faces in region', int(reg.sum()), 'cloth', int((reg & blue).sum()))

# welded vertices (by position)
_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel(); NW = wid.max() + 1
TW = wid[I]

def comps(faces):
    """Connected pieces of these faces, by shared welded edges: an array of piece ids, one per face."""
    par = np.arange(len(faces))
    def fd(x):
        while par[x] != x:
            par[x] = par[par[x]]; x = par[x]
        return x
    ed = {}
    for k, f in enumerate(faces):
        t = TW[f]
        for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            e = (min(a_, b_), max(a_, b_))
            if e in ed:
                r1, r2 = fd(ed[e]), fd(k)
                if r1 != r2: par[r1] = r2
            else: ed[e] = k
    return np.array([fd(k) for k in range(len(faces))])

drop = []
for kind in (~blue, blue):
    fs = np.nonzero(live & kind)[0]
    root = comps(fs); u, inv, cnt = np.unique(root, return_inverse=True, return_counts=True)
    inreg = np.zeros(len(u)); np.add.at(inreg, inv, reg[fs])
    small = (cnt[inv] < CHIP) & (inreg[inv] > 0.5 * cnt[inv])
    drop += fs[small].tolist()
drop = np.array(sorted(set(drop)), int)
print('chips dropped', len(drop), 'marble', int((~blue[drop]).sum()), 'cloth', int(blue[drop].sum()))
I[drop] = I[drop][:, :1]; live = I[:, 0] != I[:, 1]

# teeth: cloth triangles in the region hanging by one edge (two open edges, all live faces counted), shaved off
# pass after pass so a saw-toothed rim (d1, d4) comes down to its line
for it in range(EARS):
    cnt = {}
    for f in np.nonzero(live)[0]:
        t = TW[f]
        for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            e = (min(a_, b_), max(a_, b_)); cnt[e] = cnt.get(e, 0) + 1
    ear = []
    for f in np.nonzero(live & blue & reg)[0]:
        t = TW[f]
        if sum(cnt[(min(a_, b_), max(a_, b_))] == 1 for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))) >= 2: ear.append(f)
    if not ear: break
    I[ear] = I[ear][:, :1]; live = I[:, 0] != I[:, 1]
    print('teeth pass', it, 'shaved', len(ear))

# welded positions; a vertex is cloth if all its live faces are cloth
WP = np.zeros((NW, 3)); np.add.at(WP, wid, P); WP /= np.bincount(wid, minlength=NW)[:, None]
onm = np.zeros(NW, bool); onb = np.zeros(NW, bool); inr = np.zeros(NW, bool)
for f in np.nonzero(live)[0]:
    (onb if blue[f] else onm)[TW[f]] = True
    if reg[f]: inr[TW[f]] = True
free = onb & ~onm & inr
# the cloth's edges (and which are open: one cloth face)
ec = {}
for f in np.nonzero(live & blue)[0]:
    t = TW[f]
    for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
        e = (min(a_, b_), max(a_, b_)); ec[e] = ec.get(e, 0) + 1
E = np.array(list(ec.keys())); open_ = np.array([ec[tuple(e)] == 1 for e in E])
rimv = np.zeros(NW, bool); rimv[E[open_].ravel()] = True
def lap(Q, edges, movable, passes, lam=0.5):
    for _ in range(passes):
        s = np.zeros_like(Q); k = np.zeros(len(Q))
        np.add.at(s, edges[:, 0], Q[edges[:, 1]]); np.add.at(s, edges[:, 1], Q[edges[:, 0]])
        np.add.at(k, edges[:, 0], 1); np.add.at(k, edges[:, 1], 1)
        m = movable & (k > 0)
        Q[m] += lam * (s[m] / k[m, None] - Q[m])
    return Q
Q = WP.copy()
# the open rims first, along themselves only, then the cloth's inside (its rims held)
Q = lap(Q, E[open_], free & rimv, RIM)
Q = lap(Q, E, free & ~rimv, SMOOTH)
moved = np.linalg.norm(Q - WP, axis=1)
print('cloth vertices moved', int((moved > 1e-6).sum()), 'max', round(float(moved.max()), 4), 'rim', int((free & rimv).sum()))
P2 = P + (Q - WP)[wid]
put(pr['attributes']['POSITION'], P2.astype(np.float32))
# the moved cloth's normals made again from its faces as they now lie (smooth over the welded mesh)
if 'NORMAL' in pr['attributes']:
    N = acc(pr['attributes']['NORMAL']).astype(float)
    t = P2[I[live]]; fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    WN = np.zeros((NW, 3))
    for k in range(3): np.add.at(WN, TW[live][:, k], fn)
    WN /= np.maximum(1e-12, np.linalg.norm(WN, axis=1))[:, None]
    m = (moved > 1e-6)[wid]
    N[m] = WN[wid[m]]
    put(pr['attributes']['NORMAL'], N.astype(np.float32))
a = J['accessors'][pr['attributes']['POSITION']]; a['min'] = P2.min(0).tolist(); a['max'] = P2.max(0).tolist()
put(pr['indices'], I.ravel())
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(A[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(BIN)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(BIN), 0x004E4942) + bytes(BIN))
print('wrote', A[2])
