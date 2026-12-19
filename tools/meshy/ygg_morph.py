"""One mesh that is the Yggdrasill protecteur's trunk at one end and the furieux's at the other (backlog 254).

Run: Blender -b --factory-startup -P tools/meshy/ygg_morph.py -- dump.json out.bin
dump.json holds both trunks as the game builds them, in the root frame (reshape.ts, window.__yggdump).

The protecteur's trunk is welded and cut finer, then registered onto the furieux's step by step:
each vertex is pulled to the nearest point of the furieux, each furieux vertex pulls its nearest
vertex, and the pull is smoothed over the mesh, broadly first and finely at the end. The start
keeps the protecteur's UVs; the end takes the UVs of the nearest furieux point.

out.bin, little endian, positions and normals in each trunk's own mesh frame (the game puts them in the root's):
u32 vertices n, u32 indices m, f32 start[n*3], f32 end[n*3], u16 uvStart[n*2], u16 uvEnd[n*2] (unit = 1/65535),
u16 index[m], i8 normalStart[n*3], i8 normalEnd[n*3] (unit = 1/127), u8 colourEnd[n*3] (sRGB): the furieux's
bark sampled at each end vertex, as its UVs would smear across its texture's islands inside one triangle.
"""
import json
import struct
import sys

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

args = sys.argv[sys.argv.index('--') + 1:]
dump = json.load(open(args[0]))
out = args[1]
EDGE = float(args[2]) if len(args) > 2 else 0.06
REV = float(args[3]) if len(args) > 3 else 0.9


def part(p):
    pts = np.array(p['pts'], dtype=np.float64).reshape(-1, 3)
    tri = np.array(p['index'], dtype=np.int64).reshape(-1, 3)
    uv = np.array(p['uv'], dtype=np.float64).reshape(-1, 2)
    nrm = np.array(p['nrm'], dtype=np.float64).reshape(-1, 3)
    return pts, tri, uv, nrm, np.array(p['m']).reshape(4, 4).T


P = part(dump['p'][0])
F = part(next(p for p in dump['f'] if 'meshy' in p['mat']))

# The protecteur, welded, with its UVs on the loops.
bm = bmesh.new()
uvl = bm.loops.layers.uv.new('uv')
vs = [bm.verts.new(Vector(c)) for c in P[0]]
for t in P[1]:
    try:
        f = bm.faces.new([vs[i] for i in t])
    except ValueError:
        continue
    for lp, i in zip(f.loops, t):
        lp[uvl].uv = P[2][i]
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
for _ in range(8):
    long = [e for e in bm.edges if e.calc_length() > EDGE]
    if not long:
        break
    bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bm.verts.index_update()
print('mesh', len(bm.verts), 'verts', len(bm.faces), 'faces')

n = len(bm.verts)
start = np.array([v.co[:] for v in bm.verts])
edges = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges])
deg = np.bincount(edges.ravel(), minlength=n).astype(np.float64)


def smooth(d, rounds):
    for _ in range(rounds):
        s = np.zeros_like(d)
        for k in range(3):
            s[:, k] = np.bincount(edges[:, 0], d[edges[:, 1], k], n) + np.bincount(edges[:, 1], d[edges[:, 0], k], n)
        d = 0.5 * d + 0.5 * s / np.maximum(deg, 1)[:, None]
    return d


fbvh = BVHTree.FromPolygons([Vector(c) for c in F[0]], F[1].tolist(), epsilon=0.0)
fused = np.unique(F[1])
fpts = F[0][fused]

lo0, hi0 = start.min(0), start.max(0)
lo1, hi1 = fpts.min(0), fpts.max(0)
cur = lo1 + (start - lo0) / (hi0 - lo0) * (hi1 - lo1)

ROUNDS = [(80, 0.5)] * 12 + [(30, 0.5)] * 12 + [(10, 0.5)] * 14 + [(4, 0.6)] * 20
for i, (rounds, step) in enumerate(ROUNDS):
    near = np.array([fbvh.find_nearest(Vector(c))[0][:] for c in cur])
    d = near - cur
    kd = KDTree(n)
    for j, c in enumerate(cur):
        kd.insert(Vector(c), j)
    kd.balance()
    pull = np.zeros_like(cur)
    cnt = np.zeros(n)
    for c in fpts:
        _, j, _ = kd.find(Vector(c))
        pull[j] += c - cur[j]
        cnt[j] += 1
    hit = cnt > 0
    d[hit] = (1 - REV) * d[hit] + REV * pull[hit] / cnt[hit][:, None]
    cur = cur + step * smooth(d, rounds)
    if i % 10 == 0:
        print('round', i, 'mean gap', np.linalg.norm(d, axis=1).mean().round(4))

# not pulled onto it in the end: one vertex at a time it would spike
end = cur
near = [fbvh.find_nearest(Vector(c)) for c in cur]

# How well the end covers the furieux: distance of its vertices to the end mesh.
ebvh = BVHTree.FromPolygons([Vector(c) for c in end], [[v.index for v in f.verts] for f in bm.faces], epsilon=0.0)
gap = np.array([ebvh.find_nearest(Vector(c))[3] for c in fpts])
print('furieux uncovered: p50 %.3f p90 %.3f p99 %.3f max %.3f' % tuple(np.percentile(gap, [50, 90, 99, 100])))


def bary(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = v0 @ v0, v0 @ v1, v1 @ v1
    d20, d21 = v2 @ v0, v2 @ v1
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-14:
        return 1.0, 0.0, 0.0
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    return 1 - v - w, v, w


uvEnd = np.zeros((n, 2))
nEnd = np.zeros((n, 3))
for j, h in enumerate(near):
    t = F[1][h[2]]
    u, v, w = bary(np.array(h[0][:]), *(F[0][t[k]] for k in range(3)))
    uvEnd[j] = u * F[2][t[0]] + v * F[2][t[1]] + w * F[2][t[2]]
    nEnd[j] = u * F[3][t[0]] + v * F[3][t[1]] + w * F[3][t[2]]
pbvh = BVHTree.FromPolygons([Vector(c) for c in P[0]], P[1].tolist(), epsilon=0.0)
nStart = np.zeros((n, 3))
for j, c in enumerate(start):
    h = pbvh.find_nearest(Vector(c))
    t = P[1][h[2]]
    u, v, w = bary(np.array(h[0][:]), *(P[0][t[k]] for k in range(3)))
    nStart[j] = u * P[3][t[0]] + v * P[3][t[1]] + w * P[3][t[2]]


def local(m, pts):
    return (np.linalg.inv(m) @ np.hstack([pts, np.ones((len(pts), 1))]).T).T[:, :3]


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=1), 1e-9)[:, None]


# Split the vertices where the protecteur's UVs have seams.
key = {}
outV, outUV, idx = [], [], []
for f in bm.faces:
    for lp in f.loops:
        k = (lp.vert.index, round(lp[uvl].uv[0], 5), round(lp[uvl].uv[1], 5))
        if k not in key:
            key[k] = len(outV)
            outV.append(lp.vert.index)
            outUV.append(lp[uvl].uv[:])
        idx.append(key[k])
outV = np.array(outV)
assert len(outV) < 65536
q16 = lambda a: np.clip(np.round(np.asarray(a) * 65535), 0, 65535).astype('<u2').tobytes()
q8 = lambda a: np.clip(np.round(unit(a) * 127), -127, 127).astype('i1').tobytes()
blob = struct.pack('<II', len(outV), len(idx))
blob += local(P[4], start[outV]).astype('<f4').tobytes() + local(F[4], end[outV]).astype('<f4').tobytes()
blob += q16(outUV) + q16(uvEnd[outV]) + np.array(idx, dtype='<u2').tobytes()
blob += q8(nStart[outV]) + q8(nEnd[outV])
glb = open(args[4] if len(args) > 4 else 'public/models/furieux-meshy.glb', 'rb').read()
head = json.loads(glb[20:20 + struct.unpack('<I', glb[12:16])[0]])
body = 20 + struct.unpack('<I', glb[12:16])[0] + 8
mat = next(m for m in head['materials'] if m['name'] == 'meshy')
src = head['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
img = head['images'][src.get('source', src.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))]
view = head['bufferViews'][img['bufferView']]
open(out + '.webp', 'wb').write(glb[body + view.get('byteOffset', 0):body + view.get('byteOffset', 0) + view['byteLength']])
import bpy
im = bpy.data.images.load(out + '.webp')
W, H = im.size
px = np.array(im.pixels[:]).reshape(H, W, 4)
uv = uvEnd[outV]
cx = np.clip((uv[:, 0] * W).astype(int), 0, W - 1)
cy = np.clip(((1 - uv[:, 1]) * H).astype(int), 0, H - 1)  # glTF's v runs down, Blender's rows up
blob += np.clip(np.round(px[cy, cx, :3] * 255), 0, 255).astype('u1').tobytes()
import os
os.remove(out + '.webp')
open(out, 'wb').write(blob)
print('wrote', out, len(outV), 'vertices', len(idx) // 3, 'triangles', len(blob), 'bytes')
