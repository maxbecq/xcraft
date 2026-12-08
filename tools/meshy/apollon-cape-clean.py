# apollon-cape-clean.py: the cape's paint cleaned of its dark stains (the user, 06/12: "Tâche noire à enlever", ten pins
# on the HD stills of the cape). Meshy baked shadows into the cloth: black smears under the shield, in the folds, along
# the hem. The game paints the cape in the team's colour by the paint's blue and its brightness, so a dark texel shows
# black. Here the cape's outer face is found on the mesh (blue or dark vertices, facing out), its texels lifted to the
# cloth's brightness round them, and small dark blots filled in blue; the lining (facing in) and large dark parts (his
# collar) are left alone. The vertex colours the low tier paints with follow.
#
#   blender -b --factory-startup --python tools/meshy/apollon-cape-clean.py -- extract in.glb tex.jpg
#   blender -b --factory-startup --python tools/meshy/apollon-cape-clean.py -- clean in.glb tex.jpg out.png
#   (magick out.png -quality 95 out.jpg)
#   blender -b --factory-startup --python tools/meshy/apollon-cape-clean.py -- embed in.glb out.jpg out.png out.glb tex.jpg
import json, struct, sys
import numpy as np

A = sys.argv[sys.argv.index("--") + 1:]
b = open(A[1], "rb").read()
n = struct.unpack("<I", b[12:16])[0]
J = json.loads(b[20:20 + n])
bo = 20 + n
BIN = bytearray(b[bo + 8:bo + 8 + struct.unpack("<I", b[bo:bo + 4])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def span(i):
    a = J["accessors"][i]
    v = J["bufferViews"][a["bufferView"]]
    assert not v.get("byteStride")
    o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return a, o, a["count"] * NC[a["type"]] * np.dtype(DT[a["componentType"]]).itemsize


def acc(i):
    a, o, size = span(i)
    return np.frombuffer(bytes(BIN[o:o + size]), DT[a["componentType"]]).reshape(a["count"], -1)


prim = J["meshes"][0]["primitives"][0]
mat = J["materials"][prim["material"]]
image = J["images"][J["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
if A[0] == "extract":
    v = J["bufferViews"][image["bufferView"]]
    open(A[2], "wb").write(BIN[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]])
    print("texture", image, v["byteLength"])
    sys.exit()

import bpy


def load(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    return np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3].copy()  # rows top down, as glTF's v


def blur(a, r, times=3):
    for _ in range(times):
        for ax in (0, 1):
            c = np.cumsum(np.concatenate([np.zeros_like(a.take([0], ax)), a], ax), ax)
            hi = np.clip(np.arange(a.shape[ax]) + r + 1, 0, a.shape[ax])
            lo = np.clip(np.arange(a.shape[ax]) - r, 0, a.shape[ax])
            a = (c.take(hi, ax) - c.take(lo, ax)) / (hi - lo).reshape([-1 if k == ax else 1 for k in range(a.ndim)])
    return a


P = acc(prim["attributes"]["POSITION"]).astype(float)
U = acc(prim["attributes"]["TEXCOORD_0"]).astype(float)
C = acc(prim["attributes"]["COLOR_0"]).astype(float) / 65535
N = acc(prim["attributes"]["NORMAL"]).astype(float)
I = acc(prim["indices"]).reshape(-1, 3)
blue = (C[:, 2] > C[:, 0] * 1.4) & (C[:, 2] > 0.15)
dark = C[:, :3].max(1) < 0.12
out = (N[:, 0] * (P[:, 0] - 0.053) + N[:, 2] * (P[:, 2] + 0.02)) > 0  # facing away from his axis
cloth = (blue | dark) & out & (P[:, 1] < 1.78)

if A[0] == "clean":
    T = load(A[2])
    H, Wd = T.shape[:2]
    face = cloth[I].all(1) & blue[I].any(1)  # a blot's triangles keep a blue corner; his collar's dark ones do not
    mask = np.zeros((H, Wd), bool)
    for t in I[face]:
        uv = U[t] * [Wd, H]
        x0, y0 = np.floor(uv.min(0)).astype(int) - 1
        x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
        xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, Wd - 1) + 1), np.arange(max(y0, 0), min(y1, H - 1) + 1))
        p = np.stack([xs + 0.5, ys + 0.5], -1) - uv[0]
        e1, e2 = uv[1] - uv[0], uv[2] - uv[0]
        d = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(d) < 1e-9:
            continue
        s = (p[..., 0] * e2[1] - p[..., 1] * e2[0]) / d
        q = (e1[0] * p[..., 1] - e1[1] * p[..., 0]) / d
        inside = (s >= -0.02) & (q >= -0.02) & (s + q <= 1.02)
        mask[ys[inside], xs[inside]] = True
    lum = T @ [0.3, 0.59, 0.11]
    isblue = (T[..., 2] - np.maximum(T[..., 0] * 1.5, T[..., 1])) > 0.08  # the game's own test of the team's paint
    good = mask & isblue
    # The cloth's own colour and brightness: its clean texels, spread wide.
    wsum = blur(good.astype(np.float32), 24) + 1e-6
    hue = np.stack([blur(T[..., k] * good, 24) / wsum for k in range(3)], -1)
    near = blur(good.astype(np.float32), 24) > 0.02
    hue = np.where(near[..., None], hue, np.median(T[good], 0))
    target = hue @ [0.3, 0.59, 0.11]
    new = T.copy()
    # Dark texels of the cloth, blue or not: brought up to nine tenths of the cloth round them, in its colour.
    low = mask & (lum < 0.9 * target)
    fix = hue * (0.9 * target / np.maximum(hue @ [0.3, 0.59, 0.11], 1e-4))[..., None]
    amount = np.clip((0.9 * target - lum) / (0.25 * target), 0, 1)[..., None]  # eased in: folds keep their soft shade
    new[low] = (T * (1 - amount) + fix * amount)[low]
    # Texels of the cloth that are not its blue (rust spots on his scarf): the cloth's colour, whole.
    spot = mask & ~isblue & ~low
    new[spot] = hue[spot]
    # The paint's margin round its islands, where filtering reads: the same.
    grow = mask.copy()
    for _ in range(4):
        g = grow.copy()
        g[1:] |= grow[:-1]; g[:-1] |= grow[1:]; g[:, 1:] |= grow[:, :-1]; g[:, :-1] |= grow[:, 1:]
        grow = g
    edge = grow & ~mask & ((lum < 0.9 * target) & ((T.max(-1) < 0.2) | isblue))
    new[edge] = (T * (1 - amount) + fix * amount)[edge]
    print("texels: cloth", int(mask.sum()), "lifted", int(low.sum()), "spots", int(spot.sum()), "margin", int(edge.sum()), "of", H * Wd)
    im = bpy.data.images.new("out", Wd, H)
    im.pixels.foreach_set(np.concatenate([new, np.ones((H, Wd, 1), np.float32)], -1)[::-1].ravel())
    im.filepath_raw = A[3]
    im.file_format = "PNG"
    im.save()
    sys.exit()

# embed: the cleaned jpeg in place of the paint, and the cloth's vertex colours read from it.
jpg = open(A[2], "rb").read()
T = load(A[3])
H, Wd = T.shape[:2]
ca, co, csize = span(prim["attributes"]["COLOR_0"])
raw = np.frombuffer(bytes(BIN[co:co + csize]), np.uint16).reshape(-1, NC[ca["type"]]).copy()
ix = np.clip((U[:, 0] * Wd).astype(int), 0, Wd - 1)
iy = np.clip((U[:, 1] * H).astype(int), 0, H - 1)
lin = np.where(T <= 0.04045, T / 12.92, ((T + 0.055) / 1.055) ** 2.4)  # the paint is sRGB; were its vertex colours?
old = raw[:, :3].astype(float) / 65535
was = lin[iy, ix]
srgb_err, lin_err = np.abs(T[iy, ix] - old)[cloth & blue].mean(), np.abs(was - old)[cloth & blue].mean()
src = lin if lin_err < srgb_err else T
before = load(A[5])  # the paint as it was: only the vertices whose texel was cleaned change
import os
touched = (cloth | bool(os.environ.get("ALL"))) & (np.abs(T[iy, ix] - before[iy, ix]).max(1) > 0.03)  # ALL=1: his skin's too (apollon-blots-clean.py)
raw[touched, :3] = np.round(src[iy, ix][touched] * 65535).astype(np.uint16)
BIN[co:co + csize] = raw.tobytes()
print("vertex colours:", "linear" if lin_err < srgb_err else "sRGB", "changed", int(touched.sum()), "of", int(cloth.sum()))
while len(BIN) % 4:
    BIN.append(0)
J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": len(jpg)})
BIN += jpg
while len(BIN) % 4:
    BIN.append(0)
image["bufferView"] = len(J["bufferViews"]) - 1  # the old paint's bytes stay in the file, unread: shortcut, repack if size matters
image["mimeType"] = "image/jpeg"
J["buffers"][0]["byteLength"] = len(BIN)
js = json.dumps(J, separators=(",", ":")).encode()
while len(js) % 4:
    js += b" "
out_ = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(BIN)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(BIN), 0x004E4942) + bytes(BIN)
open(A[4], "wb").write(out_)
print("wrote", A[4], len(out_), "was", len(b))
