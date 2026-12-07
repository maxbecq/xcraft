"""apollon-collar-split.py in.glb tex.png out.glb out.png: the band round his neck cut clean from the skin beside it.

The user (07/12, face view): the band's top edge still jagged and blue on the skin, a pale fold at its end. Two causes:
  - in the texture the band's blue and the skin's white sit side by side, triangle against triangle, so at a distance
    the GPU's mipmaps blend them: a blue fringe in blocks on the skin, white teeth in the band;
  - skin just under the band pokes through the cloth's gaps (white triangles in the folds).
The pale fold: see FOLD below.
So, in the REGION round the base of the neck:
  - the cloth's own vertices (on blue faces only) are pushed out along their normal by DN, over the skin;
  - skin faces (white) within RINGS edges of the band are given vertices of their own whose UVs all point into a
    block of plain skin colour painted in an empty corner of the texture; the texels they used to cover, where they
    touch the band (first ring), are painted the band's blue. Blue now only meets blue in the texture, and the edge
    the eye sees is the band's own geometric edge.
Paint labels are as apollon-collar-paint.py left them (each face one paint).

  blender -b --factory-startup --disable-autoexec --python tools/meshy/apollon-collar-split.py -- in.glb tex.png out.glb out.png
"""
import json, os, struct, subprocess, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index('--') + 1:]
b = open(A[0], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n])
BIN = bytes(b[20 + n + 8:20 + n + 8 + struct.unpack('<I', b[20 + n:24 + n])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = v.get('byteStride'); nc = NC[a['type']]; dt = np.dtype(DT[a['componentType']])
    assert not st or st == nc * dt.itemsize, 'interleaved'
    return np.frombuffer(BIN[o:o + a['count'] * nc * dt.itemsize], dt).reshape(a['count'], nc).copy()
pr = J['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(float); U = acc(pr['attributes']['TEXCOORD_0']).astype(float)
NRM = acc(pr['attributes']['NORMAL']).astype(float); I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
im = bpy.data.images.load(A[1]); W, H = im.size
T = np.array(im.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3].copy()

Y0, Y1 = map(float, os.environ.get('REGION_Y', '1.38,1.62').split(','))
RAD = float(os.environ.get('REGION_R', '0.40')); DN = float(os.environ.get('DN', '0.004')); RINGS = int(os.environ.get('RINGS', '2'))
isblue = lambda t: (t[..., 2] > t[..., 0] * 1.4) & (t[..., 2] > 0.15)
live = I[:, 0] != I[:, 1]
c = P[I].mean(1)
nk = live & (c[:, 1] > 1.62) & (c[:, 1] < 1.68); ax = c[nk][:, [0, 2]].mean(0)
reg = live & (c[:, 1] > Y0) & (c[:, 1] < Y1) & (np.hypot(c[:, 0] - ax[0], c[:, 2] - ax[1]) < RAD)

def tri_texels(f, slack=0.0):
    uv = U[I[f]] * [W, H] - 0.5
    x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
    xs, ys = np.meshgrid(np.arange(max(0, x0), min(W - 1, x1) + 1), np.arange(max(0, y0), min(H - 1, y1) + 1))
    q = np.stack([xs.ravel(), ys.ravel()], 1).astype(float); a_, b_, c_ = uv; M = np.array([b_ - a_, c_ - a_]).T
    if abs(np.linalg.det(M)) < 1e-9: return np.zeros(0, int), np.zeros(0, int)
    l = (q - a_) @ np.linalg.inv(M).T; e = -1e-3 - slack
    ok = (l[:, 0] >= e) & (l[:, 1] >= e) & (l.sum(1) <= 1 - e)
    return q[ok, 1].astype(int), q[ok, 0].astype(int)
lab = np.zeros(len(I), bool)
for f in np.nonzero(live)[0]:
    r, cc = tri_texels(f)
    lab[f] = isblue(T[r, cc]).mean() > 0.5 if len(r) else isblue(T[np.clip(int(U[I[f]].mean(0)[1] * H), 0, H - 1), np.clip(int(U[I[f]].mean(0)[0] * W), 0, W - 1)])

_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel(); NW = wid.max() + 1; TW = wid[I]
ed = {}
for f in np.nonzero(live)[0]:
    t = TW[f]
    for a_, b2 in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): ed.setdefault((min(a_, b2), max(a_, b2)), []).append(f)
def nbs(f):
    t = TW[f]; return {g for a_, b2 in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])) for g in ed[(min(a_, b2), max(a_, b2))] if g != f}

# 0. the band's underside: at its lower lip the cloth turns under, its faces looking down, and Meshy painted them the
# marble's white: white chips all along the band's bottom edge. Faces by the band that look down (normal y under
# -UNDY) are the band's: blue, on the band's block below. UNDER passes out from the band (it stops growing at 4).
UNDY = float(os.environ.get('UNDY', '0.4')); ty = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
ty = ty[:, 1] / np.maximum(1e-12, np.linalg.norm(ty, axis=1))
under = np.zeros(len(I), bool)
for _ in range(int(os.environ.get('UNDER', '6'))):
    new = [f for f in np.nonzero(reg & ~lab & (ty < -UNDY))[0] if any(lab[g] for g in nbs(f))]
    lab[new] = True; under[new] = True
print('band underside faces made blue', int(under.sum()))

# 1. the cloth pushed out over the skin
onb = np.zeros(NW, bool); onm = np.zeros(NW, bool); inr = np.zeros(NW, bool)
for f in np.nonzero(live)[0]:
    (onb if lab[f] else onm)[TW[f]] = True
    if reg[f]: inr[TW[f]] = True
WN = np.zeros((NW, 3)); np.add.at(WN, wid, NRM); WN /= np.maximum(1e-9, np.linalg.norm(WN, axis=1))[:, None]
push = onb & ~onm & inr
P = P + (DN * WN * push[:, None])[wid]
print('cloth vertices pushed out', int(push.sum()))

# 2. the skin next to the band on texels of its own
ring = {}
front = {f for f in np.nonzero(reg & ~lab)[0] if any(lab[g] for g in nbs(f))}
for f in front: ring[f] = 1
cur = front
for k in range(2, RINGS + 1):
    cur = {g for f in cur for g in nbs(f) if reg[g] and not lab[g] and g not in ring}
    for g in cur: ring[g] = k
skin = np.array(sorted(ring), int)
print('skin faces on their own texels', len(skin), 'touching the band', len(front))
# an empty block of the texture (no triangle within PADB texels), painted the skin's mean colour
own = np.zeros((H, W), bool)
for f in np.nonzero(live)[0]:
    r, cc = tri_texels(f); own[r, cc] = True
SZ, PADB = 8, 24
cnt = np.pad(own, PADB).astype(np.int32).cumsum(0).cumsum(1)
k2 = SZ + 2 * PADB
blk = cnt[k2:, k2:] - cnt[:-k2, k2:] - cnt[k2:, :-k2] + cnt[:-k2, :-k2]
ys, xs = np.nonzero(blk == 0)
assert len(ys), 'no empty block in the texture'
by, bx = ys[0], xs[0]  # top-left of the SZ block in texel coordinates
skin_px = np.concatenate([T[tri_texels(f)][~isblue(T[tri_texels(f)])] for f in skin])
skin_col = np.median(skin_px, 0)
T[by - PADB:by + SZ + PADB, bx - PADB:bx + SZ + PADB] = skin_col  # the whole empty window, so far mipmaps stay that colour
# the texels the band-side skin faces leave behind, painted the band's blue (its median next to them)
band_px = np.concatenate([T[tri_texels(g)][isblue(T[tri_texels(g)])] for f in front for g in nbs(f) if lab[g]])
band_col = np.median(band_px, 0)
for f in front:
    r, cc = tri_texels(f, slack=0.02); T[r, cc] = band_col
# the fold at the band's end over his right shoulder (box FOLD, x y z ranges): a crumpled flap of the band, its faces
# small and hemmed in by the skin's white in the texture, so at a distance they read pale. They too get vertices of
# their own, on a second empty block painted the band's blue (times FOLDK).
fb = list(map(float, os.environ.get('FOLD', '-0.17,0.03,1.49,1.60,-0.03,0.10').split(','))); FK = float(os.environ.get('FOLDK', '0.9'))
tn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); tn /= np.maximum(1e-12, np.linalg.norm(tn, axis=1))[:, None]
fold = live & lab & ~under & (c[:, 0] > fb[0]) & (c[:, 0] < fb[1]) & (c[:, 1] > fb[2]) & (c[:, 1] < fb[3]) & (c[:, 2] > fb[4]) & (c[:, 2] < fb[5])
ys2, xs2 = np.nonzero(blk == 0); far = (np.abs(ys2 - by) > SZ + 2 * PADB) | (np.abs(xs2 - bx) > SZ + 2 * PADB)
assert far.any(), 'no second empty block'
by2, bx2 = ys2[far][0], xs2[far][0]
T[by2 - PADB:by2 + SZ + PADB, bx2 - PADB:bx2 + SZ + PADB] = band_col * FK
foldf = np.nonzero(fold)[0]
# the band's faces whose texels lie within BLEED texels of the skin's white in the texture (a UV island's border,
# whatever face that white belongs to) on the band's block too: the mipmaps bled that white in, white streaks and
# chips along the band's bottom edge
BL = int(os.environ.get('BLEED', '4')); white = own & ~isblue(T); wd = white.copy()
for _ in range(BL): wd = wd | np.roll(wd, 1, 0) | np.roll(wd, -1, 0) | np.roll(wd, 1, 1) | np.roll(wd, -1, 1)
edge = under & ~fold
for f in np.nonzero(reg & lab & ~fold)[0]:
    r, cc = tri_texels(f)
    if len(r) and wd[r, cc].any(): edge[f] = True
underf = np.nonzero(edge)[0]
print('band edge faces on the band block', len(underf))
print('fold faces on their own texels', len(foldf), 'block at', (int(bx2), int(by2)))
print('skin block at texel', (int(bx), int(by)), 'colour', np.round(skin_col, 3).tolist(), 'band', np.round(band_col, 3).tolist())

# new vertices: three per moved face, copies of the old ones but for their UV
attrs = pr['attributes']; old_n = len(P)
moved = np.concatenate([skin, foldf, underf]); src = I[moved].ravel()
tri = lambda x0, y0: (np.array([[x0 + SZ / 2 - 1.5, y0 + SZ / 2 - 1.5], [x0 + SZ / 2 + 1.5, y0 + SZ / 2 - 1.5], [x0 + SZ / 2, y0 + SZ / 2 + 1.5]]) + 0.5) / [W, H]
new_uv = np.concatenate([np.tile(tri(bx, by), (len(skin), 1)), np.tile(tri(bx2, by2), (len(foldf) + len(underf), 1))])
I[moved] = old_n + np.arange(len(src)).reshape(-1, 3)
# the flap's triangles wound inwards are turned to face out (away from the neck's axis, and up). Its normals were
# Meshy's, mostly straight up: seen from the side the cloth's sheen lit them pale lavender. They are now those of a
# rounded lump: each vertex faces away from the fold's middle (dropped by SPH), one smooth normal per position.
rad = np.c_[c[foldf, 0] - ax[0], np.zeros(len(foldf)), c[foldf, 2] - ax[1]]; rad /= np.linalg.norm(rad, axis=1)[:, None]
out = rad + [0, 0.35, 0]; out /= np.linalg.norm(out, axis=1)[:, None]
k0 = len(skin); turn = (tn[foldf] * out).sum(1) < 0
rows = np.arange(k0, k0 + len(foldf))[turn]
I[moved[rows]] = I[moved[rows]][:, [0, 2, 1]]
pc = P[src[3 * k0:3 * (k0 + len(foldf))]]; mid = pc.mean(0) - [0, float(os.environ.get('SPH', '0')), 0]
fold_n = pc - mid; fold_n /= np.linalg.norm(fold_n, axis=1)[:, None]
fw = wid[src[3 * k0:3 * (k0 + len(foldf))]]
acc_n = np.zeros((NW, 3)); np.add.at(acc_n, fw, fold_n); fold_n = acc_n[fw]; fold_n /= np.linalg.norm(fold_n, axis=1)[:, None]
print('fold triangles turned outwards', int(turn.sum()), 'of', len(foldf))
chunks = []; off = len(BIN) + (-len(BIN) % 4); NB = bytearray(BIN) + b'\0' * (-len(BIN) % 4)
for name, ai in list(attrs.items()):
    a = J['accessors'][ai]; x = acc(ai)
    if name == 'POSITION': x = P.astype(np.float32)
    add = x[src].copy()
    if name == 'TEXCOORD_0': add = new_uv.astype(x.dtype)
    if name == 'NORMAL': add[3 * len(skin):3 * (len(skin) + len(foldf))] = fold_n.astype(x.dtype)
    y = np.concatenate([x, add]); by_ = y.tobytes()
    J['bufferViews'].append({'buffer': 0, 'byteOffset': len(NB), 'byteLength': len(by_)}); NB += by_ + b'\0' * (-len(by_) % 4)
    na = {k: v for k, v in a.items() if k not in ('bufferView', 'byteOffset', 'count', 'min', 'max', 'sparse')}
    na.update(bufferView=len(J['bufferViews']) - 1, count=len(y))
    if name == 'POSITION': na['min'] = y.min(0).tolist(); na['max'] = y.max(0).tolist()
    J['accessors'].append(na); attrs[name] = len(J['accessors']) - 1
ia = J['accessors'][pr['indices']]; idt = DT[ia['componentType']]
if I.max() > np.iinfo(idt).max: idt = np.uint32; ia['componentType'] = 5125
by_ = I.astype(idt).ravel().tobytes()
J['bufferViews'].append({'buffer': 0, 'byteOffset': len(NB), 'byteLength': len(by_), 'target': 34963}); NB += by_ + b'\0' * (-len(by_) % 4)
ia.pop('byteOffset', None); ia['bufferView'] = len(J['bufferViews']) - 1
# the new paint, as JPEG in place of the base colour image (re-appended at the end)
out = bpy.data.images.new('p', W, H, alpha=True); px = np.ones((H, W, 4), np.float32); px[:, :, :3] = T[::-1]
out.pixels[:] = px.ravel(); out.filepath_raw = A[3]; out.file_format = 'PNG'; out.save()
jpg = A[3][:-4] + '.jpg'; subprocess.run(['magick', A[3], '-quality', '95', jpg], check=True); JP = open(jpg, 'rb').read()
img = [x for x in J['images'] if x.get('name') == 'Material_0_baseColor'][0]
J['bufferViews'].append({'buffer': 0, 'byteOffset': len(NB), 'byteLength': len(JP)}); NB += JP + b'\0' * (-len(JP) % 4)
img['bufferView'] = len(J['bufferViews']) - 1
J['buffers'][0]['byteLength'] = len(NB)
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(A[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(NB)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(NB), 0x004E4942) + bytes(NB))
print('vertices', old_n, '->', old_n + len(src), 'wrote', A[2])
