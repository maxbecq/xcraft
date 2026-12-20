"""apollon-cape-edges.py in.glb tex.png out.glb: the cape's last notches and spikes, and the skin the cape bones lifted.

The user's pins on the board of 07/12 (night): "Petit décroché de la cape à traiter", "Le décroché de la cape est
toujours là", "Les pics en triangle de la cape sont resté", "Il reste un bout bleu ici", "Il reste ce triangle".
- The blue bit and one triangle behind his left calf: skin vertices there carry the cloth's blue in their vertex colour,
  so rigCape (cape.ts, removed 19/12 as unused), which picked the cape by vertex colour, handed them to the cape bones and every step pulled a
  spike of skin out behind the calf, its tip blue. Each vertex whose every face is painted skin takes its texel's colour.
- The other triangle: one vertex of his calf standing 4 cm off it. The notches and teeth: the cloth's edge folding out
  in a point. Each is laid back towards its neighbours (a few rounds of averaging, within a small ball, fading out).

  blender -b --factory-startup --python tools/meshy/apollon-cape-edges.py -- in.glb tex.png out.glb
  (tex.png: the paint embedded in in.glb, as apollon-blots-clean.py wrote it)
"""
import json, struct, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index("--") + 1:]
# (centre, radius, rounds): measured on the stills by face ids (07/12), model units at rest
SMOOTH = [
    ((0.323, 1.354, -0.153), 0.04, 10),  # (07/12, v3: "Encore une excroissance, même si plus limitée")  # "Le décroché de la cape est toujours là": the cloth's front edge on his left arm
    ((-0.150, 1.408, -0.150), 0.03, 6),  # "Petit décroché": where the cloth's edge meets his right shoulder
    ((0.173, 0.448, -0.111), 0.035, 8),  # "Il reste ce triangle": the spike behind his left calf
]
# "Les pics en triangle de la cape sont resté": two teeth of cloth past the fold's edge on his right shoulder, dropped
# (laying them back pulled his shoulder's skin through the cloth); face ids as on the stills of 07/12
TEETH = [758, 793, 946, 913]
SHIN = 0.42  # below this a vertex mostly on a shin bone follows the shin alone (his knees are at 0.54)
b = open(A[0], "rb").read()
n = struct.unpack("<I", b[12:16])[0]
J = json.loads(b[20:20 + n])
bo = 20 + n
BIN = bytearray(b[bo + 8:bo + 8 + struct.unpack("<I", b[bo:bo + 4])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def span(i):
    a = J["accessors"][i]
    v = J["bufferViews"][a["bufferView"]]
    assert v.get("byteStride", 0) in (0, NC[a["type"]] * np.dtype(DT[a["componentType"]]).itemsize)
    o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return a, o, a["count"] * NC[a["type"]] * np.dtype(DT[a["componentType"]]).itemsize


def acc(i):
    a, o, size = span(i)
    return np.frombuffer(bytes(BIN[o:o + size]), DT[a["componentType"]]).reshape(a["count"], -1).copy()


def put(i, arr):
    a, o, size = span(i)
    raw = arr.astype(DT[a["componentType"]]).tobytes()
    assert len(raw) == size
    BIN[o:o + size] = raw


prim = J["meshes"][0]["primitives"][0]
at = prim["attributes"]
P = acc(at["POSITION"]).astype(float)
U = acc(at["TEXCOORD_0"]).astype(float)
C16 = acc(at["COLOR_0"])
C = C16.astype(float) / 65535
I = acc(prim["indices"]).reshape(-1, 3)
im = bpy.data.images.load(A[1])
w, h = im.size
T = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]

# skin with the cloth's vertex colour: every face round it painted skin
uv = U[I]
bs = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]], float)
bs /= bs.sum(1)[:, None]
pt = np.einsum("sk,fkc->fsc", bs, uv)
tx = T[np.clip((pt[..., 1] * h).astype(int), 0, h - 1), np.clip((pt[..., 0] * w).astype(int), 0, w - 1)]
face_cape = (((tx[..., 2] > tx[..., 0] * 1.08) & (tx[..., 2] > 0.15)) | (tx.max(-1) < 0.3)).mean(1) > 0.5
r, g, bl = C[:, 0], C[:, 1], C[:, 2]
vcape = ((bl > r * 1.4) & (bl > 0.15)) | (np.maximum(np.maximum(r, g), bl) < 0.12)  # rigCape's own test
nf = np.bincount(I.ravel(), minlength=len(P))
nc = np.bincount(I.ravel(), weights=np.repeat(face_cape, 3), minlength=len(P))
mis = vcape & (nf > 0) & (nc == 0)
# their colour: the paint of their faces (the texel under the vertex itself may be the cloth's, at an island's edge);
# a vertex sitting on cloth texels also takes its faces' middle for its texture point, so no blue tip shows
cnt = np.bincount(I.ravel(), minlength=len(P))[:, None]
paint = np.zeros((len(P), 3))
np.add.at(paint, I.ravel(), np.repeat(tx.mean(1), 3, axis=0))
paint /= np.maximum(cnt, 1)
mid = np.zeros((len(P), 2))
np.add.at(mid, I.ravel(), np.repeat(uv.mean(1), 3, axis=0))
mid /= np.maximum(cnt, 1)
own = T[np.clip((U[:, 1] * h).astype(int), 0, h - 1), np.clip((U[:, 0] * w).astype(int), 0, w - 1)]
on_cloth = mis & (((own[:, 2] > own[:, 0] * 1.08) & (own[:, 2] > 0.15)) | (own.max(-1) < 0.3))
U[on_cloth] = mid[on_cloth]
put(at["TEXCOORD_0"], U.astype(np.float32))
C16[mis, :3] = np.round(np.clip(paint[mis], 0, 1) * 65535)
put(at["COLOR_0"], C16)
print("skin vertices with the cloth's colour, recoloured", int(mis.sum()), "texture point moved", int(on_cloth.sum()))
# below his knees a shin follows its leg alone: a share of the hips there pulled a calf's skin out behind it as he stood
Jn = acc(at["JOINTS_0"])
Wt = acc(at["WEIGHTS_0"]).astype(float)
names = [J["nodes"][j].get("name") for j in J["skins"][0]["joints"]]
thigh = np.isin(Jn, [i for i, nm in enumerate(names) if nm in ("Hips", "LeftUpLeg", "RightUpLeg", "Spine")])
shin = (P[:, 1] < SHIN) & ((Wt * np.isin(Jn, [i for i, nm in enumerate(names) if nm in ("LeftLeg", "RightLeg")])).sum(1) > 0.5)
fix = shin & ((Wt * thigh).sum(1) > 0.02)
Wt[fix] *= ~thigh[fix]
Wt[fix] /= Wt[fix].sum(1, keepdims=True)
put(at["WEIGHTS_0"], Wt.astype(np.float32))
print("shin vertices freed of the hips", int(fix.sum()))

# the points laid back: on the mesh welded by position, each vertex in a ball pulled towards its neighbours' mean
_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True)
wid = wid.ravel()
Q = np.zeros((wid.max() + 1, 3))
Q[wid] = P
TW = wid[I]
E = np.r_[TW[:, [0, 1]], TW[:, [1, 2]], TW[:, [2, 0]]]
E = np.unique(np.sort(E, 1), axis=0)
E = np.r_[E, E[:, ::-1]]
deg = np.bincount(E[:, 0], minlength=len(Q)).astype(float)
for c, rad, rounds in SMOOTH:
    d = np.linalg.norm(Q - np.array(c), axis=1)
    k = np.clip(1 - d / rad, 0, 1) ** 0.5 * (deg > 0)  # whole near the point, nothing at the ball's edge; loose points stay
    before = Q.copy()
    for _ in range(rounds):
        mean = np.zeros_like(Q)
        np.add.at(mean, E[:, 0], Q[E[:, 1]])
        mean /= np.maximum(deg, 1)[:, None]
        Q += (mean - Q) * (0.6 * k)[:, None]
    print("laid back", c, "vertices", int((k > 0).sum()), "moved most", round(float(np.linalg.norm(Q - before, axis=1).max()), 4))
I[TEETH] = I[TEETH][:, :1]  # a face on one point draws nothing
put(prim["indices"], I.ravel())
P32 = Q[wid].astype(np.float32)
put(at["POSITION"], P32)
pa = J["accessors"][at["POSITION"]]
pa["min"], pa["max"] = P32.min(0).tolist(), P32.max(0).tolist()
js = json.dumps(J, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
open(A[2], "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(BIN)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(BIN), 0x004E4942) + bytes(BIN))
print("wrote", A[2])
