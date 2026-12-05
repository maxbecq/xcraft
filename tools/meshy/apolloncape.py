"""Apollon v4's cape rebuilt in Blender (05/12): Meshy's flaps below the shoulders (crumpled, slit, sawtooth edges, grey
scraps) are cut, and two faceted panels hang in their place from under the shoulders and the shield, open at the back
as in the ChatGPT back view: team blue outside, night-blue lining inside, flat facets, their own UV islands painted
flat in the texture's free space (a retexture can paint them later), `_cape` = 1 on them (render/godrig.ts).
blender -b -P apolloncape.py -- in.glb out.glb"""
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
OUTER = (0.094, 0.184, 0.608)  # the old cape's median colours: teamSkin turns both to the team's
LINING = (0.086, 0.106, 0.298)
TOP, HEM = 2.45, 0.55
NU, NT = 7, 9  # facets across, down
SPIKE, HAIR_PASSES = 0.45, 3
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects['apollon']
me = o.data
img = next(n for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image
W, H = img.size
px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.active
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)


def colour_of(f, layer):
    u = sum((l[layer].uv for l in f.loops), start=Vector((0, 0))) / len(f.loops)
    return px[min(int(u.y % 1 * H), H - 1), min(int(u.x % 1 * W), W - 1), :3]


def bluish(c): return c[2] > c[0] + 0.1 and c[2] > c[1]
def goldish(c): return c[0] > 0.35 and c[2] < 0.5 * c[0] and c[1] > 0.35 * c[0]


# 1. the old flaps: cape-coloured faces (pinholes filled) and whatever hangs well behind him or dark, below the shoulders
cs = set(f for f in bm.faces if bluish(colour_of(f, uv)))
for _ in range(3):
    cs |= set(f for f in bm.faces if f not in cs and sum(g in cs for e in f.edges for g in e.link_faces if g is not f) >= 2)


def drop(f):
    c = f.calc_center_median()
    if c.z >= 2.3: return False
    if f in cs and c.y > 0.2: return True
    if c.z < 2.25 and c.y > 0.37: return True  # his back and legs reach 0.33 at most
    return c.y > 0.3 and max(colour_of(f, uv)) < 0.2


cut = [f for f in bm.faces if drop(f)]
bmesh.ops.delete(bm, geom=cut, context='FACES')
faces = set(bm.faces); scraps = []
while faces:
    f0 = faces.pop(); st = [f0]; comp = [f0]
    while st:
        f = st.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g in faces: faces.remove(g); st.append(g); comp.append(g)
    if len(comp) < 150: scraps += comp
bmesh.ops.delete(bm, geom=scraps, context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
print('cut', len(cut), 'scraps', len(scraps))

# his hair's shards blunted (the drawing's curls are rounded chunks): a gold vertex standing far out of its ring is
# pulled most of the way back toward it, a few passes
hair = [v for v in bm.verts if v.co.z > 2.95 and v.link_faces and
        sum(goldish(colour_of(f, uv)) for f in v.link_faces) * 2 > len(v.link_faces)]
moved = 0
for _ in range(HAIR_PASSES):
    new = {}
    for v in hair:
        ring = [e.other_vert(v).co for e in v.link_edges]
        if len(ring) < 3: continue
        m = sum(ring, Vector()) / len(ring)
        d = v.co - m
        if d.length > SPIKE * sum((r - v.co).length for r in ring) / len(ring): new[v] = m + d * 0.35
    for v, c in new.items(): v.co = c
    moved += len(new)
print('hair verts', len(hair), 'blunted', moved)

# 2. what the panels hang against: his body (no cape, no gold) and the shoulder cape left above
trees = []
for keep in (lambda c: not bluish(c) and not goldish(c), bluish):
    b = bm.copy(); ub = b.loops.layers.uv.active
    bmesh.ops.delete(b, geom=[f for f in b.faces if not keep(colour_of(f, ub))], context='FACES')
    trees.append(BVHTree.FromBMesh(b)); b.free()
tb, tr = trees


def back(tree, x, z):
    h = tree.ray_cast(Vector((x, 3, z)), Vector((0, -1, 0)))
    return h[0].y if h[0] else None


def tri(a): return 1 - 2 * abs(a % 1 - 0.5)  # 0..1..0: the folds


# 3. the panels, inner edge (u 0) to outer (u 1), top (t 0) to hem (t 1); his left (x > 0) is s = 1
panels = []
for s in (-1, 1):
    G = np.zeros((NT + 1, NU + 1, 3))
    for j in range(NT + 1):
        t = j / NT
        for i in range(NU + 1):
            u = i / NU
            top = TOP + 0.17 * u  # from under the shield to over the shoulder
            z = top - t * (top - HEM) - 0.06 * u * t  # the hem dips at the outer edge
            xi, xo = 0.16 + 0.13 * t, 0.45 + 0.29 * t ** 1.5
            x = s * (xi + (xo - xi) * u)
            y = 0.34 + 0.26 * t  # flares back to the hem: the legs swing through the opening
            y -= (0.07 + 0.07 * t) * ((u - 0.3) / 0.7) ** 2
            y += 0.04 * t * tri(u * 2.5 + 0.25 * (s + 1)) * (0 < i < NU)  # folds, growing to the hem
            yb, yr = back(tb, x, z), back(tr, x, z)
            if yb is not None: y = max(y, yb + 0.05)
            if yr is not None and z > 1.9: y = max(y, yr + 0.025)  # over the shoulder cape's ragged edge
            if abs(x) < 0.4 and z > 2.2: y = min(y, 0.46)  # under the shield
            G[j, i] = (x, y, z)
    panels.append((s, G))

# 4. UV islands in the texture's free space, one texel density for all four
occ = np.zeros((256, 256), bool)
for f in bm.faces:
    us = np.array([l[uv].uv[:] for l in f.loops]) % 1
    (a0, b0), (a1, b1) = (us.min(0) * 256).astype(int), np.minimum((us.max(0) * 256).astype(int), 255)
    occ[b0:b1 + 1, a0:a1 + 1] = True
isl = []  # world width, height of each island
for s, G in panels:
    wd = max(np.linalg.norm(np.diff(G[j], axis=0), axis=1).sum() for j in range(NT + 1))
    ht = max(np.linalg.norm(np.diff(G[:, i], axis=0), axis=1).sum() for i in range(NU + 1))
    isl += [(wd, ht), (wd, ht)]


def place(scale):
    o2 = occ.copy(); out = []
    for wd, ht in isl:
        rw, rh = int(math.ceil(wd * scale)) + 2, int(math.ceil(ht * scale)) + 2
        if rw >= 256 or rh >= 256: return None
        I = np.pad(o2.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        S = I[rh:, rw:] - I[:-rh, rw:] - I[rh:, :-rw] + I[:-rh, :-rw]
        ok = np.argwhere(S == 0)
        if not len(ok): return None
        r, c = ok[0]
        o2[r:r + rh, c:c + rw] = True
        out.append((c + 1, r + 1, rw - 2, rh - 2))  # cells, a cell's margin round each
    return out


lo, hi = 1.0, 200.0
for _ in range(30):
    mid = (lo + hi) / 2
    if place(mid): lo = mid
    else: hi = mid
rects = place(lo)
print('UV scale', round(lo, 1), 'cells per unit; rects', rects)

# 5. faces: outside (normal away from him), lining 12 mm in, wound the other way
lay = bm.faces.layers.int.new('panel')
k = 0
for s, G in panels:
    N = np.zeros_like(G)
    for j in range(NT + 1):
        for i in range(NU + 1):
            n = np.cross(G[j, min(i + 1, NU)] - G[j, max(i - 1, 0)], G[min(j + 1, NT), i] - G[max(j - 1, 0), i])
            n /= np.linalg.norm(n)
            N[j, i] = n if n[1] > 0 else -n
    for side, off, col in (('out', 0.0, OUTER), ('in', -0.012, LINING)):
        c0, r0, cw, rh = rects[k]; k += 1
        V = [[bm.verts.new(G[j, i] + off * N[j, i]) for i in range(NU + 1)] for j in range(NT + 1)]
        at = {V[j][i]: (j, i) for j in range(NT + 1) for i in range(NU + 1)}
        for j in range(NT):
            for i in range(NU):
                q = [V[j][i], V[j][i + 1], V[j + 1][i + 1], V[j + 1][i]]
                tris = ((q[0], q[1], q[2]), (q[0], q[2], q[3])) if (i + j) % 2 else ((q[0], q[1], q[3]), (q[1], q[2], q[3]))
                for tv in tris:
                    f = bm.faces.new(tv)
                    f.material_index = 0; f[lay] = 1; f.smooth = False
                    f.normal_update()
                    if (f.normal.y > 0) != (side == 'out'): f.normal_flip()
                    for l in f.loops:
                        jj, ii = at[l.vert]
                        uu = ii / NU if s > 0 else 1 - ii / NU
                        l[uv].uv = ((c0 + uu * cw) / 256, (r0 + (1 - jj / NT) * rh) / 256)
        # paint the island flat, a little past its edge
        y0, y1 = int(r0 / 256 * H) - 8, int((r0 + rh) / 256 * H) + 8
        x0, x1 = int(c0 / 256 * W) - 8, int((c0 + cw) / 256 * W) + 8
        px[max(y0, 0):y1, max(x0, 0):x1, :3] = col
print('panel faces', sum(1 for f in bm.faces if f[lay]))

bm.to_mesh(me); bm.free()
# flat facets on the panels, his body's own normals kept
pan = np.zeros(len(me.polygons), np.int32); me.attributes['panel'].data.foreach_get('value', pan)
cn = np.array([c.vector[:] for c in me.corner_normals])
capev = np.zeros(len(me.vertices), np.float32)
for p in me.polygons:
    if pan[p.index]:
        cn[p.loop_start:p.loop_start + p.loop_total] = p.normal[:]
        capev[list(p.vertices)] = 1
me.normals_split_custom_set([tuple(n) for n in cn])
me.attributes.remove(me.attributes['panel'])
me.attributes.new('_cape', 'FLOAT', 'POINT').data.foreach_set('value', capev)
img.pixels.foreach_set(px.ravel()); img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90,
                          export_attributes=True)
print('DONE')
