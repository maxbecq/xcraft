"""apollon-armpit-fill.py in.glb out.glb: the hollow before each of his armpits filled (the user, 08/12 c: « un petit creux
en triangle qu'il faudrait combler »). There the mesh folds deep between his chest and his arm, and the fold's bare
skin drew a notch in his tunic. The verts in BOX (each side of his trunk's middle CX, before him) are smoothed toward
their neighbours' mean (Laplacian, ITER passes of LAMBDA), weighted down to nothing at the box's edges so the rest of
him does not move; their normals are then recomputed from the faces round them. Run apollon-cloth-mask.py after it.
Run with Blender's python (numpy), from tools/meshy.
"""
import json, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import gltf_nodes as g

CX = 0.0575
BOX = {'y': (1.24, 1.42), 'side': (0.12, 0.22), 'z': (-0.01, 0.16)}
ITER = int(os.environ.get('ITER', 8)); LAMBDA = float(os.environ.get('LAMBDA', 0.5))

src, dst = sys.argv[1:3]
J, BIN = g.load(src)
prim = J['meshes'][0]['primitives'][0]; at = prim['attributes']
P = g.acc(J, BIN, at['POSITION']).astype(np.float64); N = g.acc(J, BIN, at['NORMAL']).astype(np.float64)
I = g.acc(J, BIN, prim['indices']).astype(int).reshape(-1, 3)
_, wid = np.unique(np.round(P, 5), axis=0, return_inverse=True); wid = wid.ravel(); W = wid.max() + 1
Pw = np.zeros((W, 3)); Pw[wid] = P
TW = wid[I]
nb = [set() for _ in range(W)]
for t in TW:
    for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
        if a != b: nb[a].add(b); nb[b].add(a)

def ramp(v, lo, hi, m=0.02):  # 1 inside, falling to 0 over m at each end
    return np.clip(np.minimum(v - lo, hi - v) / m, 0, 1)
side = np.abs(Pw[:, 0] - CX)
wt = ramp(Pw[:, 1], *BOX['y']) * ramp(side, *BOX['side']) * ramp(Pw[:, 2], *BOX['z'])
mv = np.nonzero(wt > 0)[0]
print('verts moved', len(mv))
for _ in range(ITER):
    mean = np.array([Pw[list(nb[v])].mean(0) for v in mv])
    Pw[mv] += (LAMBDA * wt[mv])[:, None] * (mean - Pw[mv])
d = np.linalg.norm(Pw[wid] - P, axis=1); print('largest move', round(float(d.max()), 4))
# normals of the moved verts (and their neighbours) from their faces, area weighted, over all their split copies
fn = np.cross(Pw[TW[:, 1]] - Pw[TW[:, 0]], Pw[TW[:, 2]] - Pw[TW[:, 0]])
Nw = np.zeros((W, 3))
for k in range(3): np.add.at(Nw, TW[:, k], fn)
Nw /= np.linalg.norm(Nw, axis=1)[:, None] + 1e-12
touch = np.zeros(W, bool); touch[mv] = True
for v in mv: touch[list(nb[v])] = True
ch = touch[wid]
P2 = Pw[wid].astype(np.float32); N2 = N.astype(np.float32); N2[ch] = Nw[wid][ch]

def put(i, val):
    global BIN
    acc = J['accessors'][i]; o = J['bufferViews'][acc['bufferView']].get('byteOffset', 0) + acc.get('byteOffset', 0)
    BIN = BIN[:o] + val.tobytes() + BIN[o + val.nbytes:]
    acc['min'], acc['max'] = val.min(0).tolist(), val.max(0).tolist()
put(at['POSITION'], P2); put(at['NORMAL'], N2)
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(BIN)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(BIN), 0x004E4942) + BIN)
print('wrote', dst)
