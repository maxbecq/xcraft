"""apollon-cape-sheet.py in.glb tex.jpg out.glb [plot.ppm]: his cape as one sheet of cloth, its lining's faces out.

The user's pins on the HD stills (06/12): "Le dessous de la cape n'est pas propre, formes 3D horizontales distordues",
"Forme bizarre : comme une excroissance du mollet ?", "Pointe étrange", "Ici c'est incompréhensible et pas très propre",
"L'intérieur de la cape doit être retexturé et retravaillé". Meshy made the cape a closed skin: its outer face, a dark
lining inside, flat panels closing the hem, and membranes welding the lining to his calves. Only the outer face is cloth.
Here every face of the cape below his shoulders that is lining (dark by its vertices' paint or by its texel) goes, with
the faces joining cape to leg; the outer face stays, seen from both sides (the material is double sided), its inside
painted by the game (models.ts). Faces only below his collar: no vertex moves or goes there, so what the game measures
on them (cape.ts) holds. The one move is at his nape, where the cloth's tongue is laid down.

  blender -b --factory-startup --python tools/meshy/apollon-cape-sheet.py -- in.glb tex.jpg out.glb
"""
import json, struct, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index("--") + 1:]
TOP = 1.42  # below his collar
HANG = 1.0  # below this it hangs free: only what faces out is cloth
SHIN = (0.1, 0.62, 0.105)  # between his feet and his tunic, further than this from a leg's bone is not leg
AXIS = (0.053, -0.02)  # his axis (x, z)
OUT = -0.15  # a fold may face a little in
UNDER = -0.55  # turned under: the hem's panels
NAPE = (1.5, 1.68, -0.12, 0.25)  # the cloth standing behind his neck: from this y to this one (his wreath is above), behind this z, its height kept by this
b = open(A[0], "rb").read()
n = struct.unpack("<I", b[12:16])[0]
J = json.loads(b[20:20 + n])
bo = 20 + n
BIN = bytearray(b[bo + 8:bo + 8 + struct.unpack("<I", b[bo:bo + 4])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def acc(i):
    a = J["accessors"][i]
    v = J["bufferViews"][a["bufferView"]]
    o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(bytes(BIN[o:o + a["count"] * NC[a["type"]] * np.dtype(DT[a["componentType"]]).itemsize]), DT[a["componentType"]]).reshape(a["count"], -1)


prim = J["meshes"][0]["primitives"][0]
at = prim["attributes"]
P = acc(at["POSITION"]).astype(float)
UV = acc(at["TEXCOORD_0"]).astype(float)
C = acc(at["COLOR_0"]).astype(float) / 65535
I = acc(prim["indices"]).reshape(-1, 3)
Jn, Wt = acc(at["JOINTS_0"]), acc(at["WEIGHTS_0"]).astype(float)
names = [J["nodes"][j].get("name") for j in J["skins"][0]["joints"]]
im = bpy.data.images.load(A[1])
w, h = im.size
px = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]  # rows top down, as glTF's v

blue = (C[:, 2] > C[:, 0] * 1.4) & (C[:, 2] > 0.15)
dark = C[:, :3].max(1) < 0.12
cape = blue | dark
shin = np.zeros(len(P))
for k in range(4):
    shin += np.where(np.isin(Jn[:, k], [i for i, nm in enumerate(names) if nm and ("Leg" in nm and "Up" not in nm or "Foot" in nm or "Toe" in nm)]), Wt[:, k], 0)
shin /= np.maximum(Wt.sum(1), 1e-9)

# each face by its paint, at seven points of it: cloth blue, lining dark, his skin neither
uv = UV[I]
bary = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [2, 2, 0.2], [2, 0.2, 2], [0.2, 2, 2]], float)
bary /= bary.sum(1)[:, None]
pts = np.einsum("sk,fkc->fsc", bary, uv)
texel = px[np.clip((pts[..., 1] * h).astype(int), 0, h - 1), np.clip((pts[..., 0] * w).astype(int), 0, w - 1)]
is_blue = texel[..., 2] > texel[..., 0] * 1.08
is_dark = texel.max(-1) < 0.25
texel_blue = is_blue.mean(1) > 0.6
cape_face = (is_blue | is_dark).mean(1) > 0.6
tri = P[I]
low = tri[:, :, 1].max(1) < TOP
nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
nrm /= np.maximum(np.linalg.norm(nrm, axis=1), 1e-12)[:, None]
cen = tri.mean(1)
away = np.c_[cen[:, 0] - AXIS[0], np.zeros(len(cen)), cen[:, 2] - AXIS[1]]
away /= np.maximum(np.linalg.norm(away, axis=1), 1e-12)[:, None]
# cloth seen from outside: blue, facing away from him, not turned under
hangs = cen[:, 1] < HANG
outer = low & texel_blue & (~hangs | (((nrm * away).sum(1) > OUT) & (nrm[:, 1] > UNDER)))
# the one sheet of it that holds his back: what joins it edge to edge, on the mesh welded by position
_, weld_id = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True)
T = weld_id.ravel()[I]
edges = {}
for f in np.nonzero(outer)[0]:
    for k in range(3):
        edges.setdefault(tuple(sorted((T[f, k], T[f, (k + 1) % 3]))), []).append(f)
seed = max(np.nonzero(outer)[0], key=lambda f: -cen[f, 2] - abs(cen[f, 0] - AXIS[0]) - abs(cen[f, 1] - 0.8))
sheet = np.zeros(len(I), bool)
sheet[seed] = True
todo = [seed]
while todo:
    f = todo.pop()
    for k in range(3):
        for g in edges[tuple(sorted((T[f, k], T[f, (k + 1) % 3])))]:
            if not sheet[g]:
                sheet[g] = True
                todo.append(g)
# every other face of the cape below his collar goes: lining, hem panels, membranes to his calves, loose shards
out = low & cape_face & ~sheet
# but above his hips the lining closes his hollow back: it stays, painted as cloth (apollon-blots-clean.py)
closes = ~hangs
print("lining faces kept on his back", int((out & closes).sum()))
out &= ~closes
# and what stands off his shins without being cloth: the membranes' ends, painted pale (measured from his leg bones)
inv = acc(J["skins"][0]["inverseBindMatrices"]).reshape(-1, 4, 4)
at_rest = {nm: np.linalg.inv(inv[i].T)[:3, 3] for i, nm in enumerate(names)}


def off_bone(q, a, b):
    t = np.clip(((q - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(q - a - t[:, None] * (b - a), axis=1)


off = np.minimum.reduce([off_bone(cen, at_rest[side + a], at_rest[side + b]) for side in ("Left", "Right") for a, b in (("UpLeg", "Leg"), ("Leg", "Foot"))])
stray = ~sheet & (tri[:, :, 1].min(1) > SHIN[0]) & (tri[:, :, 1].max(1) < SHIN[1]) & (off > SHIN[2])
print("stray", int((stray & ~out).sum()), "furthest skin kept", round(float(off[(tri[:, :, 1].min(1) > SHIN[0]) & (tri[:, :, 1].max(1) < SHIN[1]) & ~stray & ~sheet].max()), 3))
out |= stray
print("faces", len(I), "outer", int(outer.sum()), "sheet", int(sheet.sum()), "out", int(out.sum()), "left", int((~out).sum()))
# the tongue of cloth Meshy stood against his nape ("Pourquoi la cape monte-t-elle ainsi derrière le cou ?") laid down
up = (blue | dark) & (P[:, 1] > NAPE[0]) & (P[:, 1] < NAPE[1]) & (P[:, 2] < NAPE[2])
P32 = acc(at["POSITION"]).copy()
P32[up, 1] = NAPE[0] + (P32[up, 1] - NAPE[0]) * NAPE[3]
pa = J["accessors"][at["POSITION"]]
pv = J["bufferViews"][pa["bufferView"]]
po = pv.get("byteOffset", 0) + pa.get("byteOffset", 0)
assert pv.get("byteStride", 12) == 12
BIN[po:po + P32.nbytes] = P32.tobytes()
pa["min"], pa["max"] = P32.min(0).tolist(), P32.max(0).tolist()
print("nape verts lowered", int(up.sum()))
keep = I[~out].astype(acc(prim["indices"]).dtype)
a = J["accessors"][prim["indices"]]
v = J["bufferViews"][a["bufferView"]]
o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
raw = keep.tobytes()
BIN[o:o + len(raw)] = raw  # the view keeps its size: the tail is read by nothing
a["count"] = keep.size
J["buffers"][0]["byteLength"] = len(BIN)
js = json.dumps(J, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
open(A[2], "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(BIN)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(BIN), 0x004E4942) + bytes(BIN))
print("wrote", A[2])
