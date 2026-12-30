# Yggdrasill protecteur (589, option A at 3.30 tiles, validated in Blender 30/12): the game's model out of v8-h328.blend.
# The Branche's export (branche_v7_export.py) with this tree's own parts: a sash of 15 rings, a frayed end 13 points wide,
# four rune stones (their flat faces closed onto a point, to be strips like the rest) and their glyphs. Its bones and its
# planted shape: protecteur_a_poses.py, protecteur_a_squelette.py, then branche_v7_habiller.mjs.
#   blender -b ../rendus/v8-h328.blend --python export.py -- OUT.glb [tris of wood and cloth] [px] [mesh]     (mesh: no bake, the counts alone)
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
args = sys.argv[sys.argv.index('--') + 1:]; OUT = os.path.abspath(args[0]); TRIS = int(args[1]) if len(args) > 1 else 11800; PX = int(args[2]) if len(args) > 2 else 2048; DRY = 'mesh' in args
HEIGHT = 3.30  # tiles, its crown's top: the height the user chose (30/12)
sc = bpy.context.scene
def verts(o): a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def norms(o): a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('normal', a); return a.reshape(-1, 3).astype(float)
for o in [o for o in bpy.data.objects if o.name.split('.')[0] == 'pierre']:   # a stone: its four rings, and each flat face closed onto its middle
    c = verts(o).reshape(4, 6, 3); r = np.concatenate([np.repeat(c[:1].mean(1, keepdims=True), 6, 1), c, np.repeat(c[3:].mean(1, keepdims=True), 6, 1)]).reshape(-1, 3)
    me = bpy.data.meshes.new('pierre'); me.from_pydata([tuple(v) for v in r], [], [(i * 6 + j, i * 6 + (j + 1) % 6, i * 6 + 6 + (j + 1) % 6, i * 6 + 6 + j) for i in range(5) for j in range(6)]); me.materials.append(o.data.materials[0])
    n = bpy.data.objects.new('pierre', me); sc.collection.objects.link(n); bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.update()
objs = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'sol']; CO = {o.name: verts(o) for o in objs}; NO = {o.name: norms(o) for o in objs}
SCALE = HEIGHT / max(c[:, 2].max() for c in CO.values())
box = np.concatenate(list(CO.values())); print('ECHELLE %.4f' % SCALE, 'boite', box.min(0).round(2), box.max(0).round(2))

# ---------------------------------------------------------------- each surface as a grid: rings along it, sides round it
class Sheet: pass
sheets = []
for o in objs:
    base = o.name.split('.')[0]
    if base == 'feuilles': continue
    s = Sheet(); s.o = o; s.name = o.name; s.co = CO[o.name]; s.no = NO[o.name]; n = len(s.co); s.closed = True; s.back = False; s.kind = base
    if base == 'echarpe' and n == 1440: s.seg, s.idx = 96, np.arange(1440).reshape(96, 15).T; s.kind = 'tour'
    elif base == 'echarpe' and len(o.modifiers): s.seg, s.idx = 12, np.arange(n).reshape(-1, 13); s.closed = False; s.back = True; s.kind = 'pan'
    elif base == 'pierre': s.seg, s.idx = 6, np.arange(36).reshape(6, 6)
    else: s.seg = len(o.data.polygons[-1].vertices); s.idx = np.arange(n - 1).reshape(-1, s.seg)
    P = s.co[s.idx]; s.mid = P.mean(1); s.rad = np.linalg.norm(P - s.mid[:, None], axis=2).mean(1)
    s.l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(s.mid if s.kind != 'tour' else P[:, 0], axis=0), axis=1))]); s.L = s.l[-1]
    if s.kind == 'pierre':   # its normals told: each flat face's own at its middle, outwards round its rim (the closed points have none)
        c = s.co.reshape(6, 6, 3); ax = c[5].mean(0) - c[0].mean(0); ax /= np.linalg.norm(ax); out = c - c.mean((0, 1)); out /= np.maximum(np.linalg.norm(out, axis=2, keepdims=True), 1e-9); out[0] = -ax; out[5] = ax; out[1] = out[1] * .5 - ax * .87; out[4] = out[4] * .5 + ax * .87; s.no = (out / np.linalg.norm(out, axis=2, keepdims=True)).reshape(-1, 3)
    if s.kind == 'pierre': s.l = np.array([0, .105, .116, .150, .161, .266]); s.L = s.l[-1]   # its faces spread flat at each end of the strip
    if s.kind == 'bois' and s.seg == 5: continue  # the twigs inside the leaves
    sheets.append(s)

hv, hf = [], []; off = 0
for s in sheets:
    hv += [tuple(v) for v in s.co]; hf += [tuple(off + i for i in p.vertices) for p in s.o.data.polygons]; off += len(s.co)
TREE = BVHTree.FromPolygons(hv, hf)
g = (1 + 5 ** .5) / 2; k = np.arange(48); z = 1 - 2 * (k + .5) / 48; a = 2 * math.pi * k / g; RAYS = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)
def seen(p, n):
    """whether a point of the skin sees out from between the strands"""
    o = Vector(p + n * .004)
    for r in RAYS:
        if r @ n > .15 and TREE.ray_cast(o, Vector(r), .30)[0] is None: return True
    return False
for s in sheets:
    s.see = np.ones(s.idx.shape, bool)
    if s.kind in ('bois', 'eclat') and s.seg >= 6: s.see = np.array([[seen(s.co[i], s.no[i]) for i in row] for row in s.idx])
print('VUS', round(float(np.mean(np.concatenate([s.see.ravel() for s in sheets if s.kind == 'bois']))), 2))

def rings(s, tol):
    """the rings kept: its line and its girth held within tol"""
    n = len(s.mid); X = np.concatenate([s.mid, s.rad[:, None]], 1); keep = {0, n - 1}; todo = [(0, n - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2: continue
        t = ((s.l[a:b + 1] - s.l[a]) / max(1e-9, s.l[b] - s.l[a]))[:, None]; e = np.linalg.norm(X[a:b + 1] - X[a] * (1 - t) - X[b] * t, axis=1); m = int(e.argmax())
        if e[m] > tol or s.l[b] - s.l[a] > s.far: m = m if e[m] > tol * .5 and 0 < m < b - a else (b - a) // 2; keep.add(a + m); todo += [(a, a + m), (a + m, b)]
    return sorted(keep)
def sides(s):
    if s.kind == 'tour': k = 24
    elif s.kind == 'pan': return [0, 2, 4, 6, 8, 10, 12]
    elif s.kind == 'echarpe': k = 8
    elif s.kind == 'pierre': k = 6
    elif s.kind == 'perle': k = 4
    else: r = s.rad.max(); k = 7 if r > .075 else 6 if r > .045 else 5 if r > .026 else 4 if r > .012 else 3
    return sorted({round(i * s.seg / k) for i in range(k)}) + [s.seg]
low_roots = lambda s: s.mid[:, 2].min() < .12
for s in sheets: s.far = .22 if s.kind == 'bois' and low_roots(s) else .16 if s.kind == 'pan' else .05 if s.kind == 'tour' else .5; s.J = sides(s)
def cells(s, tol):
    I = rings(s, min(tol, {'perle': .003, 'fente': .006, 'sillon': .008, 'rune': .004}.get(s.kind, 9))) if s.kind not in ('tour', 'pierre') else list(range(0, 15, 2)) if s.kind == 'tour' else list(range(6)); out = []
    for a, b in zip(I[:-1], I[1:]):
        for c, d in zip(s.J[:-1], s.J[1:]):
            js = [j % s.seg if s.closed else j for j in range(c, d + 1)]
            if s.kind == 'pan':
                if np.mean([(i, j) in s.cloth for i in range(a, b) for j in range(c, d)]) < .5: continue
            elif not s.see[a:b + 1][:, js].any(): continue
            out.append((a, b, c, d))
    return out
for s in sheets:
    if s.kind == 'pan': s.cloth = {divmod(min(p.vertices), 13) for p in s.o.data.polygons}
count = lambda tol: sum(len(cells(s, tol)) * (4 if s.back else 2) for s in sheets)
lo, hi = .001, .08
for _ in range(9):
    m = (lo * hi) ** .5
    if count(m) > TRIS: lo = m
    else: hi = m
for s in sheets: s.cells = cells(s, hi)
sheets = [s for s in sheets if s.cells]
import collections
tally = collections.Counter()
for s in sheets: tally[s.kind + str(s.seg)] += len(s.cells) * (4 if s.back else 2)
print('TOLERANCE %.4f' % hi, 'triangles', count(hi), dict(tally), 'nappes', len(sheets))

# ---------------------------------------------------------------- the picture's plan: each sheet a strip, its long side along U
for s in sheets:
    P = s.co[s.idx]; w = np.linalg.norm(np.diff(np.concatenate([P, P[:, :1]], 1) if s.closed else P, axis=1), axis=2).sum(1); s.W = float(np.percentile(w, 80)); s.turn = s.W > s.L  # turn: sides along U
order = sorted(sheets, key=lambda s: -min(s.W, s.L)); GAP = 5
def pack(D):
    x = y = h = 0
    for s in order:
        a, b = max(s.W, s.L) * D, min(s.W, s.L) * D; a, b = max(4, a), max(4, b)
        if a > PX - 2 * GAP: a = PX - 2 * GAP
        if x + a + GAP > PX: x, y, h = 0, y + h, 0
        s.at = (x + GAP / 2, y + GAP / 2, a, b); x += a + GAP; h = max(h, b + GAP)
    return y + h <= PX
lo, hi = 20., 3000.
for _ in range(30):
    m = (lo + hi) / 2
    if pack(m): lo = m
    else: hi = m
pack(lo); print('TEXTURE %.0f px par unite' % lo)
for s in sheets: s.flip = False
def uv(s, i, j):
    a, b = s.l[i] / s.L, j / s.seg; a, b = (b, a) if s.turn else (a, b); b = 1 - b if s.flip else b; x, y, w, h = s.at; return ((x + a * w) / PX, (y + b * h) / PX)
for s in sheets:  # none mirrored
    i, k, c, d = s.cells[6 if s.kind == 'pierre' else 0]; A, B, C = [np.array(uv(s, *q)) for q in ((i, c), (i, d), (k, d))]; p = [s.co[s.idx[a, b % s.seg if s.closed else b]] for a, b in ((i, c), (i, d), (k, d))]
    out = np.cross(p[1] - p[0], p[2] - p[0]) @ s.no[s.idx[i, c % s.seg if s.closed else c]]; area = np.cross(np.append(B - A, 0), np.append(C - A, 0))[2]; s.out = out > 0; s.flip = (area > 0) != (out > 0)

# ---------------------------------------------------------------- the light mesh
V, N, UVS, SRC, F = [], [], [], [], []; seen_ = {}
def vert(s, i, j, side):
    k = (s.name, i, j, side)
    if k not in seen_: v = int(s.idx[i, j % s.seg if s.closed else j]); seen_[k] = len(V); V.append(s.co[v] * SCALE); N.append(s.no[v] * side); UVS.append(uv(s, i, j)); SRC.append((s.name, v))
    return seen_[k]
for s in sheets:
    for a, b, c, d in s.cells:
        for side in ((1, -1) if s.back else (1,)):
            q = [vert(s, *x, side) for x in ((a, c), (a, d), (b, d), (b, c))]; q = q if s.out == (side > 0) else q[::-1]
            k = np.linalg.norm(np.subtract(V[q[0]], V[q[2]])) <= np.linalg.norm(np.subtract(V[q[1]], V[q[3]])); F += [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if k else [(q[0], q[1], q[3]), (q[1], q[2], q[3])]
print('BOIS sommets', len(V), 'triangles', len(F))

# ---------------------------------------------------------------- the leaves: a rosette's five spread ones on a card, its three standing ones on another across it
fe = next(o for o in objs if o.name == 'feuilles'); L6 = CO['feuilles'].reshape(-1, 8, 6, 3); assert len(L6) * 48 == len(CO['feuilles'])
cl = np.empty(len(fe.data.loops) * 4, np.float32); fe.data.color_attributes['col'].data.foreach_get('color', cl); COL = cl.reshape(len(L6), 8, 8, 4)[:, :, :, :3].mean((1, 2))
foot = L6[:, :, :2].mean(2); tip = L6[:, :, 4:].mean(2); q0 = foot.mean(1); d = tip - foot; away = d.sum(1); away /= np.linalg.norm(away, axis=1)[:, None]; size = np.linalg.norm(d, axis=2).max(1)
x = d[:, 0] - (d[:, 0] * away).sum(1)[:, None] * away; x /= np.linalg.norm(x, axis=1)[:, None]; y = np.cross(away, x)
LV, LN, LUV, LC, LF, LS = [], [], [], [], [], []
for i in range(len(L6)):
    up = (d[i, :5] @ away[i]).mean(); R = 1.02 * size[i]
    x2 = d[i, 5] - (d[i, 5] @ away[i]) * away[i]; x2 /= np.linalg.norm(x2); H = 1.0 * size[i]
    for quad, u0 in (([q0[i] + away[i] * up * .62 + x[i] * a * R + y[i] * b * R for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0), ([q0[i] + x2 * a * H * .62 + away[i] * b * H for a, b in ((-1, 0), (1, 0), (1, 1), (-1, 1))], .5)):
        k = len(LV)
        for v, (a, b) in zip(quad, ((0, 0), (1, 0), (1, 1), (0, 1))): LV.append(v * SCALE); LN.append(away[i]); LUV.append((u0 + a * .5, b)); LC.append(COL[i] * (.90, .96, 1))   # a little cooler: the game's warm sun turned its silver-blue to mauve; LS.append(i)
        LF += [(k, k + 1, k + 2, k + 3)]
print('FEUILLES cartes', len(LF), 'triangles', 2 * len(LF), '| TOTAL', len(F) + 2 * len(LF))
def mesh(name, v, f, n, u, c=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v], [], f); l = me.uv_layers.new(name='UVMap'); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', np.array(u, np.float32)[vi].ravel())
    if c is not None: me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([np.array(c), np.ones((len(c), 1))], 1).astype(np.float32).ravel())
    me.attributes.new('_ID', 'FLOAT', 'POINT').data.foreach_set('value', np.arange(len(v), dtype=np.float32))   # which point of -points.npz: habiller.mjs gives it its bones
    me.normals_split_custom_set_from_vertices([tuple(x / np.linalg.norm(x)) for x in n]); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
low, crown = mesh('protecteur', V, F, N, UVS), mesh('leaves', LV, LF, LN, LUV, LC)
np.savez(OUT[:-4] + '-points.npz', nom=np.array([s for s, _ in SRC]), point=np.array([k for _, k in SRC]), feuille=np.array(LS), carte=np.array(LV) / SCALE, repos=np.array(V) / SCALE, normale=np.array(N), normcarte=np.array(LN), echelle=SCALE)
if DRY: sys.exit()

# ---------------------------------------------------------------- the leaves' picture: five spread flat, seen from above; three standing, side by side
W = 256; yy, xx = (np.mgrid[0:W, 0:W] + .5) / W * 2 - 1; pic = np.zeros((W, 2 * W, 4), np.float32); pic[:, :, :3] = .62
def leaf(cell, ox, oy, ang, ln, tone):
    u = ((xx - ox) * math.cos(ang) + (yy - oy) * math.sin(ang)) / ln; v = (-(xx - ox) * math.sin(ang) + (yy - oy) * math.cos(ang)) / (ln * .25)   # u from its stalk to its tip
    uu = np.clip(u, 0, 1); w = .92 * np.sin(math.pi * np.minimum(1, uu ** 1.35 * .985 + .01)) ** .72; m = (u > 0) & (u < .99) & (abs(v) < np.maximum(w, np.where(uu < .3, .07, 0)))
    t = .74 + .26 * uu - np.maximum(0, 1 - abs(v) / .08) * (1 - uu) * .30 - .10 * (abs(v) / np.maximum(w, .01)) ** 3; pic[:, cell * W:cell * W + W][m] = np.stack([t * tone] * 3 + [np.ones_like(t)], 2)[m]
for k, tone in zip(range(5), (.90, 1., .84, .97, .88)): leaf(0, 0, 0, k / 5 * 2 * math.pi, .97, tone)
for k in range(3): leaf(0, 0, 0, (k + .35) / 3 * 2 * math.pi, .52, 1.06)
for a, tone in ((.50, .86), (-.48, .92), (.02, 1.04)): leaf(1, 0, -.98, math.pi / 2 + a, 1.86 * (1 - .10 * abs(a)), tone)
im = bpy.data.images.new('feuilles', 2 * W, W, alpha=True); im.pixels = np.clip(pic, 0, 1).ravel().tolist(); im.filepath_raw = OUT[:-4] + '-feuilles.png'; im.file_format = 'PNG'; im.save(); im.pack()
m = bpy.data.materials.new('branche_feuilles'); m.use_nodes = True; T_, K_ = m.node_tree.nodes, m.node_tree.links; b = next(x for x in T_ if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .85; tx = T_.new('ShaderNodeTexImage'); tx.image = im
vc = T_.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'; mx = T_.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; K_.new(tx.outputs[0], mx.inputs[6]); K_.new(vc.outputs[0], mx.inputs[7]); K_.new(mx.outputs[2], b.inputs['Base Color'])
gt = T_.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = .5; K_.new(tx.outputs[1], gt.inputs[0]); K_.new(gt.outputs[0], b.inputs['Alpha']); m.use_backface_culling = False; crown.data.materials.append(m)

# ---------------------------------------------------------------- the bake: v7's own skin into the strips (each of its points knows its place there), then its relief told from the light mesh's
sc.render.engine = 'CYCLES'; sc.cycles.samples = 8; sc.cycles.use_denoising = False; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
for v in pr.devices: v.use = v.type != 'CPU'
sc.cycles.device = 'CPU'; low.hide_render = crown.hide_render = True
def image(name): i = bpy.data.images.new(name, PX, PX, alpha=True, float_buffer=True); i.colorspace_settings.name = 'Non-Color'; i.pixels = np.zeros(PX * PX * 4, np.float32); return i
def target(mat, img): n = mat.node_tree.nodes; t = n.get('cible') or n.new('ShaderNodeTexImage'); t.name = 'cible'; t.image = img; n.active = t; [setattr(x, 'select', x == t) for x in n]
def select(os_):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os_: o.select_set(True)
    bpy.context.view_layer.objects.active = os_[0]
bybake = collections.defaultdict(list)
for s in sheets:
    me = s.o.data
    if me.uv_layers: me.uv_layers[0].active_render = True
    else: me.uv_layers.new(name='UVMap')
    l = me.uv_layers.new(name='atlas'); me.uv_layers.active = l; me.uv_layers[0].active_render = True; where = {int(v): (i, j) for i, row in enumerate(s.idx) for j, v in enumerate(row)}; U = np.full((len(me.loops), 2), -1., np.float32)
    for p in me.polygons:
        g = [where.get(v) for v in p.vertices]
        if None in g or len({i for i, _ in g}) != 2: continue
        js = [j for _, j in g]; wrap = s.closed and max(js) - min(js) > 1
        for li, (i, j) in zip(p.loop_indices, g): U[li] = uv(s, i, s.seg if wrap and j == 0 else j)
    l.data.foreach_set('uv', U.ravel())
    for md in s.o.modifiers: md.show_render = md.show_viewport = False
RAW = OUT[:-4] + '-cuisson.npz'; key_ = np.array([v for s in sheets for v in (*s.at, s.flip, s.turn)], float)
def place(s): x, y, w, h = (int(round(v)) for v in s.at); return slice(max(0, y - 2), y + h + 2), slice(max(0, x - 2), x + w + 2)
kept = np.load(RAW) if os.path.exists(RAW) else None; again = kept is None or len(kept['plan']) != len(key_) or abs(kept['plan'] - key_).max() > 1e-6
C, O = image('couleur'), image('objet'); sc.render.bake.margin = 0; sc.render.bake.use_clear = False; os_ = [s.o for s in sheets]; mats = {o.data.materials[0] for o in os_}; select(os_)
for mt in mats: target(mt, C)
if again: bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=0, use_clear=False); print('CUIT couleur', flush=True)
for mt in mats: target(mt, O)
if again: bpy.ops.object.bake(type='NORMAL', normal_space='OBJECT', margin=0, use_clear=False); print('CUIT relief', flush=True)
low.hide_render = False; Nm, Tm = image('n'), image('t'); mt = bpy.data.materials.new('mesure'); mt.use_nodes = True; n = mt.node_tree.nodes; n.clear(); e = n.new('ShaderNodeEmission'); ou = n.new('ShaderNodeOutputMaterial'); mt.node_tree.links.new(e.outputs[0], ou.inputs[0])
ad = n.new('ShaderNodeVectorMath'); ad.operation = 'MULTIPLY_ADD'; ad.inputs[1].default_value = ad.inputs[2].default_value = (.5, .5, .5); mt.node_tree.links.new(ad.outputs[0], e.inputs[0]); ge = n.new('ShaderNodeNewGeometry'); tg = n.new('ShaderNodeTangent'); tg.direction_type = 'UV_MAP'; tg.uv_map = 'UVMap'
low.data.materials.append(mt); select([low]); sc.cycles.samples = 1
for img, src in ((Nm, ge.outputs['Normal']), (Tm, tg.outputs[0])): mt.node_tree.links.new(src, ad.inputs[0]); target(mt, img); bpy.ops.object.bake(type='EMIT', margin=0, use_clear=False)
get = lambda i: np.array(i.pixels[:], np.float32).reshape(PX, PX, 4)
ln_, tn = get(Nm), get(Tm); c, on = (get(C), get(O)) if again else (kept['c'].astype(np.float32), kept['o'].astype(np.float32))
if again: np.savez(RAW, c=c.astype(np.float16), o=on.astype(np.float16), plan=key_)
got = c[:, :, 3] > .5; hit = got & (ln_[:, :, 3] > .5); print('TEXELS cuits %.2f, dont maille legere %.2f' % (got.mean(), hit.mean()))
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=2)[:, :, None], 1e-6)
nn, tt, hh = unit(ln_[:, :, :3] * 2 - 1), tn[:, :, :3] * 2 - 1, unit(on[:, :, :3] * 2 - 1); tt = unit(tt - (tt * nn).sum(2)[:, :, None] * nn); bb = np.cross(nn, tt); t3 = np.stack([(hh * tt).sum(2), (hh * bb).sum(2), (hh * nn).sum(2)], 2); t3[:, :, 2] = np.maximum(t3[:, :, 2], .15); t3 = unit(t3); t3[~hit] = (0, 0, 1)
def bleed(a, ok, n=8):
    a, ok = a.copy(), ok.copy()
    for _ in range(n):
        s_, w_ = np.zeros_like(a), np.zeros(ok.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): q = np.roll(ok, (dy, dx), (0, 1)); s_ += np.roll(a, (dy, dx), (0, 1)) * q[:, :, None]; w_ += q
        new = ~ok & (w_ > 0); a[new] = s_[new] / w_[new][:, None]; ok |= new
    return a, ok
got &= bleed(ln_[:, :, :3], hit, 3)[1]; rgb = c[:, :, :3].copy()   # what is never seen is left out: a flat tone, light to load
LIT = []   # the strips that give light: the trunk's cracks, the stones' glyphs
for s in sheets:
    q = place(s); a, g_ = rgb[q], got[q]
    if s.kind in ('fente', 'rune'): LIT.append(q)
    if s.kind in ('fente', 'rune'): a *= 1.7                                  # its own light
    if s.kind in ('tour', 'echarpe', 'pan'):                        # the player's colour: told by its blue (models.ts teamMask), in its folds and on its stains too
        blue = np.ones(a.shape[:2], bool); a *= 1.0 + .6 * np.clip(.10 - a.max(2, keepdims=True), 0, .1) / .1; a[:, :, 2] = np.where(blue, np.maximum(a[:, :, 2], np.maximum(1.5 * a[:, :, 0], a[:, :, 1]) + .125), a[:, :, 2]); a[~g_] = a[g_ & blue].mean(0); g_[:] = True
    rgb[q] = a; got[q] = g_
rgb, ok = bleed(rgb, got, 6); rgb[~ok] = rgb[got].mean(0); srgb = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-9) ** (1 / 2.4) - .055)
def save(name, a, space):
    PX = len(a); i = bpy.data.images.new(name, PX, PX); i.colorspace_settings.name = space; i.pixels = np.concatenate([np.clip(a, 0, 1), np.ones((PX, PX, 1))], 2).astype(np.float32).ravel().tolist(); i.filepath_raw = f'{OUT[:-4]}-{name}.png'; i.file_format = 'PNG'; i.save(); return i
em = np.zeros_like(srgb)
for q in LIT: em[q] = srgb[q]
E_ = save('lueur', (lambda a: a.reshape(PX // 4, 4, PX // 4, 4, 3).mean((1, 3)))(em), 'sRGB')   # their own light, painted: the game's sun and shade leave it as it is
D_, R_ = save('diffuse', srgb, 'sRGB'), save('normal', unit((lambda a: a.reshape(PX // 2, 2, PX // 2, 2, 3).mean((1, 3)))(bleed(t3, hit)[0])) * .5 + .5, 'Non-Color')
m = bpy.data.materials.new('meshy'); m.use_nodes = True; T_, K_ = m.node_tree.nodes, m.node_tree.links; b = next(x for x in T_ if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .85
a, r, nm = T_.new('ShaderNodeTexImage'), T_.new('ShaderNodeTexImage'), T_.new('ShaderNodeNormalMap'); a.image, r.image = D_, R_; K_.new(a.outputs[0], b.inputs['Base Color']); K_.new(r.outputs[0], nm.inputs['Color']); K_.new(nm.outputs[0], b.inputs['Normal']); e_ = T_.new('ShaderNodeTexImage'); e_.image = E_; K_.new(e_.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.; low.data.materials.clear(); low.data.materials.append(m)
select([low, crown]); crown.hide_render = False
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT', export_image_format='AUTO', export_animations=False, export_vertex_color='MATERIAL', export_attributes=True)
for o in objs: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT[:-4] + '.blend'); print('FINI', OUT, os.path.getsize(OUT))
