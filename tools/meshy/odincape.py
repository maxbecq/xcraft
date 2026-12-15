"""Odin E2's cape (programme 3D des dieux 15/12; the vigie: « La cape est mal faite, elle s'arrête droit sur les
cheveux longs d'Odin », Hadès's the one cape made well so far): hadescape.py as it is, the body read at Hadès's size
(scaled by K = odin's height / 2.95) and the cape scaled back, in the team blue (Thor's) with no lighter hem band
(the E2 board has none). It lies on his back under his long hair: the hair (`_hair`, odinarmure.py) is left out of the
back it rests on, then laid back over its outside where they meet.
What follows is Hadès's and Thor's cape's own account.

The new Thor's cape, a real piece of cloth (the user, 11/12, after the energy sheet: « tentons la cape simple blender
… la couleur joueur »), as in WC3, SC2 or Dota: a mesh of its own joined to the body, opaque, a little thick, simple
in shape (broad at the shoulders, a few broad vertical folds, a sharp hem with a lighter band, no rags), its folds,
shadows and lights painted in its texture, matte.
Its paint is the team blue (models.ts teamSkin: blue texels take the team colour, their lightness kept), so the cape
comes in each player's colour as the apron does. The atlas is lengthened (2048 x 2560): the old one kept as it was on
top, every UV brought into it, the cape painted in the new band below (the glow map lengthened the same, dark there).
Marked `_cape` (1): godrig.ts procRig hangs it on a chain of three bones down the back (RigSpec.flutter), the arms
take none of it.
Runs on the game's model (thornouveau.py's output); the result goes to public/models as it is (not compress.sh).
Two gold clasps hold it at the shoulders; its inside a lining of its own (`--doublure=r,g,b`, the outside's blue if
none). A motif can be laid over its outside (`--motif=over.png`: RGBA, its width along the cape from the collar to the
hem, its height across it, left to right seen from behind), and lit (`--lueur=glow.png`, the same layout).
Usage: Blender -b --factory-startup -P thornouveau-cape.py -- in.glb out.glb [--motif=over.png] [--lueur=glow.png]
[--doublure=0.7,0.5,0.15] [--dos=0.4] [--haut=2.95] [--taille=4.0]"""
import sys, math, bpy, bmesh, numpy as np
args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
opt = lambda k: next((a.split("=", 1)[1] for a in args if a.startswith(f"--{k}=")), None)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
parts = [o for o in bpy.context.scene.objects if o.type == "MESH"]

# --- the atlas lengthened: old pixels on top, a band of BAND rows below for the cape
mat = body.data.materials[0]
nt = mat.node_tree
bsdf = nt.nodes["Principled BSDF"]
base = bsdf.inputs["Base Color"].links[0].from_node.image
glow = bsdf.inputs["Emission Color"].links[0].from_node.image if bsdf.inputs["Emission Color"].links else None
W, H = base.size
BAND = 512
NH = H + BAND
S = H / NH  # old v -> BAND/NH + v * S


def taller(img, fill):
    a = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
    b = np.empty((NH, W, 4), np.float32)
    b[:BAND] = fill
    b[BAND:] = a
    out = bpy.data.images.new(img.name, W, NH)
    return out, b


nbase, B = taller(base, [0.05, 0.1, 0.5, 1])
nglow, G = taller(glow, [0, 0, 0, 1]) if glow else (None, None)
for o in parts:
    if o.data.materials and o.data.materials[0].name in ("marteau", "couronne", "bident"): continue  # (thorarmure.py: on an image of its own)
    if o.name.startswith("lance"): continue  # (odinarmure.py: Gungnir on images of its own)
    uv = o.data.uv_layers.active.data
    a = np.empty(len(uv) * 2); uv.foreach_get("uv", a); a = a.reshape(-1, 2)
    a[:, 1] = BAND / NH + a[:, 1] * S
    uv.foreach_set("uv", a.ravel())

# --- the body's back, read off the mesh (Blender frame: z up, -y the front, +y behind)
me = body.data
K = float(opt("taille") or 4.0) / 2.95  # his height over Hadès's: the body read at Hadès's size, the cape scaled back
VO = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", VO); VO = VO.reshape(-1, 3)
V = VO / K
arm = np.zeros(len(V), np.float32)
if "_ARM" in me.attributes: me.attributes["_ARM"].data.foreach_get("value", arm)
hair = np.zeros(len(V), np.float32)
if "_HAIR" in me.attributes: me.attributes["_HAIR"].data.foreach_get("value", hair)
torso = V[(arm < 0.5) & (hair < 0.5) & ~((np.abs(V[:, 0]) > 0.42) & (V[:, 2] > 1.0) & (V[:, 2] < 2.4))]
ZT, ZH = float(opt("haut") or 2.95) / K, 0.17  # from the collar (--haut, his own units) to a hand above the ground
DROP = 0.11  # its top edge falling from the collar over the shoulders
ROWS, COLS = 30, 44
FOLDS = 3.5
# the band's rows: the outside, then the lining and the clasps' gold side by side
OUT, LIN = 440, 448
CLASP = W - 64
mid = np.median(torso[(torso[:, 2] > 0.6) & (torso[:, 2] < 1.2), 0])
# (--dos=0.4) how far out from the spine the back sets the cape's clearance and its yoke rests on the body: on the
# armour of board 5 the pauldrons' backs held it off the back as a panel, and its yoke climbing over them tore its top
# edge (the vigie, 10/12); beyond, the cape tucks under them, its sides kept off the body by the push below
DOS = float(opt("dos") or 9)


def half(v):  # half its width: the shoulders' breadth, flaring to the hem
    return 0.4 + 0.32 * v ** 1.5  # within the arms higher up (wider, its sides went through them)


def behind(z, x0, x1):  # the body's furthest back within x0..x1 about height z
    sel = torso[(np.abs(torso[:, 2] - z) < 0.08) & (torso[:, 0] > x0) & (torso[:, 0] < x1)]
    return sel[:, 1].max() if len(sel) else None


grid = np.zeros((ROWS + 1, COLS + 1, 3))
clear = -1e9
for r in range(ROWS + 1):
    v = r / ROWS
    z = ZT + (ZH - ZT) * v
    hw = half(v)
    b = behind(z, mid - min(hw, DOS), mid + min(hw, DOS))
    clear = max(clear - 0.012, b if b is not None else clear)  # never coming back in much further down
    for c in range(COLS + 1):
        u = c / COLS
        X = (u - 0.5) * 2
        x = mid + X * hw
        zt = ZT - DROP * X * X
        z = zt + (ZH - zt) * v
        fold = math.cos(2 * math.pi * FOLDS * u) * (0.018 + 0.09 * v ** 1.1) * (1 - 0.7 * X * X)  # (full at its sides they folded its edge back in)
        # (0.065: at Hadès's 0.05 bits of Odin's tunic back showed through it, 15/12)
        y = clear + 0.065 + 0.22 * v ** 1.2 - 0.06 * X * X * (0.35 + 0.65 * v) - 0.34 * X ** 4 * v ** 1.3 + fold  # full as the sheet's, its edges wrapping round low down, clear of the robe
        near = behind(z, x - 0.1, x + 0.1)  # its sides, wrapping round, kept off the robe
        if near is not None: y = max(y, near + 0.06)  # its thickness (0.03, laid inward) and a clear gap: at 0.04 the robe's white showed through its folds' hollows as buttons (the vigie, 10/12)
        grid[r, c] = (x, y, z)

# Its yoke: the top edge carried forward over the shoulders (seen from above, as the game's camera does, a cape
# starting behind them left their tops bare), resting on them; at the neck it stays at its back.
YOKE = 4
lid = torso[torso[:, 2] < 2.42]


def surface(x, y):  # the body's top there
    sel = lid[(np.abs(lid[:, 0] - x) < 0.05) & (np.abs(lid[:, 1] - y) < 0.05)]
    return sel[:, 2].max() if len(sel) else None


yoke = np.zeros((YOKE, COLS + 1, 3))
for c in range(COLS + 1):
    x0, y0, z0 = grid[0, c]
    side = min(1.0, max(0.0, (abs(x0 - mid) - 0.16) / 0.2))
    # (at the neck it comes up to it too: the robe's white collar showed in a jagged line over its edge)
    yf = y0 - (y0 - 0.07) * side * side * (3 - 2 * side) - 0.035 - 0.07 * (1 - side)
    for k in range(YOKE):
        t = (YOKE - k) / YOKE  # the first row the furthest forward
        y = y0 + (yf - y0) * t
        top = surface(x0, y) if abs(x0 - mid) < DOS else None
        z = max(z0, top + 0.025) if top is not None else z0
        yoke[k, c] = (x0, y, z)
if DOS < 9:  # its top edge clean (the vigie, 10/12: resting on the armour's collar it came out torn): smoothed across
    for _ in range(8):
        p = np.pad(yoke, ((0, 0), (1, 1), (0, 0)), mode="edge")
        yoke[:, :, 1:] = (p[:, :-2, 1:] + 2 * yoke[:, :, 1:] + p[:, 2:, 1:]) / 4
grid = np.concatenate([yoke, grid])
ROWS += YOKE

# Its sides nowhere closer to the robe than its thickness and a little (the vigie, 10/12: in 3/4 back a column of the robe's
# white showed through its side, as buttons): each point below the yoke too near the body (arms apart), or inside it,
# set out along the body's surface normal.
from mathutils import Vector
from mathutils.bvhtree import BVHTree
keep = (np.ones(len(V), bool) if not arm.any() else arm < 0.5) & (hair < 0.5)
idx = np.cumsum(keep) - 1
tris = [[int(idx[i]) for i in p.vertices] for p in me.polygons if all(keep[i] for i in p.vertices)]
tree = BVHTree.FromPolygons([Vector(v) for v in V[keep]], tris)
GAP = 0.065  # the cape 0.03 thick, laid inward of these points
def push():
    n = 0
    for r in range(YOKE, ROWS + 1):
        for c in range(COLS + 1):
            if abs(grid[r, c][0] - mid) < 0.25: continue  # its back clear already (pushed there, it dented)
            q = Vector(grid[r, c])
            bk = behind(q.z, q.x - 0.08, q.x + 0.08)  # (Hadès: already behind the robe there, left alone: Meshy's robe
            if bk is None or q.y > bk + GAP: continue  # normals turned in pushed such points into notches)
            loc, nrm, _i, d = tree.find_nearest(q)
            if loc is None: continue
            if nrm.dot(q - loc) < 0 or d < GAP:
                grid[r, c] = loc + nrm * GAP; n += 1
    return n
# pushed point by point it dented: the push spread over its neighbours (a soft swell), then pushed again to be sure
start = grid.copy()
pushed = push()
delta = grid - start
for _ in range(14):  # (6 left Hadès's sides jagged where they wrap his robe)
    p = np.pad(delta, ((1, 1), (1, 1), (0, 0)), mode="edge")
    soft = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 2 * delta) / 6
    delta = np.where(np.abs(soft) > np.abs(delta), soft, delta)
delta[:YOKE] = 0
grid = start + delta
print("cape points set off the robe", pushed, "after smoothing", push(), flush=True)

grid *= K  # back to his size
bm = bmesh.new()
vs = [[bm.verts.new(grid[r, c]) for c in range(COLS + 1)] for r in range(ROWS + 1)]
uvl = bm.loops.layers.uv.new("UVMap")
for r in range(ROWS):
    for c in range(COLS):
        f = bm.faces.new((vs[r][c], vs[r][c + 1], vs[r + 1][c + 1], vs[r + 1][c]))
        for loop, (rr, cc) in zip(f.loops, ((r, c), (r, c + 1), (r + 1, c + 1), (r + 1, c))):
            # the band lies along the cape: its length across the atlas, its width up the band
            loop[uvl].uv = ((rr / ROWS) * 0.998 + 0.001, (2 + (OUT - 4) * cc / COLS) / NH)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
cm = bpy.data.meshes.new("cape"); bm.to_mesh(cm); bm.free()
cape = bpy.data.objects.new("cape", cm); bpy.context.scene.collection.objects.link(cape)
for p in cm.polygons: p.use_smooth = True
# facing out behind him
cm.calc_loop_triangles()
if np.mean([p.normal.y for p in cm.polygons]) < 0: cm.flip_normals()
n_out = len(cm.polygons)

# His long hair laid over the cape's outside: each hair vertex within reach of it, in front of it or inside it, set out
# along its normal to HG beyond it, the shift spread over the hair's neighbours (else the locks tore at its edge)
HG = 0.04
ctree = BVHTree.FromPolygons([Vector(p) for p in grid.reshape(-1, 3)],
                             [[int(f.vertices[j]) for j in range(4)] for f in cm.polygons])
delta = np.zeros_like(VO)
for i in np.flatnonzero(hair > 0.5):
    loc, nrm, _i, d = ctree.find_nearest(Vector(VO[i]))
    if loc is None or d > 0.3: continue
    if nrm.y < 0: nrm = -nrm  # its outside faces back
    dv = Vector(VO[i]) - loc; sd = dv.dot(nrm)
    if d > 0.01 and abs(sd) / d < 0.9: continue  # past its edge (above its collar, on the head): left as it is
    if sd < HG: delta[i] = np.array(nrm * (HG - sd))
# the hair moved whole (its locks are loose parts, thick: pushed vertex by vertex, the outer ones stayed and the cape
# came through them): each hair vertex takes the largest push near it, fading with distance (into the head above)
from mathutils.kdtree import KDTree
need = np.flatnonzero(np.linalg.norm(delta, axis=1) > 1e-5)
kd = KDTree(len(need))
for j, i in enumerate(need): kd.insert(Vector(VO[i]), j)
kd.balance()
RH = 0.18
moved = delta.copy()
for i in np.flatnonzero(hair > 0.5):
    best = moved[i]
    for co_, j, dd in kd.find_range(Vector(VO[i]), 2 * RH):
        cand = delta[need[j]] * math.exp(-(dd / RH) ** 2)
        if np.linalg.norm(cand) > np.linalg.norm(best): best = cand
    moved[i] = best
delta = moved
VO += delta
# under the hair the cape painted in its shadow: through the gaps between the locks its blue showed in patches
laid = np.flatnonzero(np.linalg.norm(delta, axis=1) > 1e-4)  # (only the hair laid on it: what stayed under is hidden)
kh = KDTree(len(laid))
for j, i in enumerate(laid): kh.insert(Vector(VO[i]), j)
kh.balance()
under = np.array([[kh.find(Vector(grid[r, c]))[2] < 0.08 for c in range(COLS + 1)] for r in range(ROWS + 1)])
# and its collar's middle, under the hair's top, where the locks lie past its edge and none was laid on it
under[:YOKE + 3] |= np.abs(grid[:YOKE + 3, :, 0] - mid * K) < 0.32 * K
me.vertices.foreach_set("co", VO.ravel()); me.update()
print("hair laid over the cape", int((np.linalg.norm(delta, axis=1) > 1e-4).sum()), "vertices, most",
      round(float(np.linalg.norm(delta, axis=1).max()), 3), flush=True)
sol = cape.modifiers.new("epaisseur", "SOLIDIFY"); sol.thickness = 0.022 * K; sol.offset = -1; sol.use_rim = True
bpy.context.view_layer.objects.active = cape
bpy.ops.object.modifier_apply(modifier="epaisseur")
cm.materials.append(mat)
# its inside and its rim on the lining's rows: the faces turned towards the body (from a point inside it, under the
# collar, its outside faces away)
uvd = cm.uv_layers.active.data
for p in cm.polygons:
    c = p.center
    away = (c.x - mid * K) * p.normal.x + (c.y - 0.04 * K) * p.normal.y + (c.z - min(c.z, 2.05 * K)) * p.normal.z
    if away > 0 and abs(p.normal.length) > 0: continue
    for li in p.loop_indices:
        u, v = uvd[li].uv
        uvd[li].uv = (min(u, (CLASP - 8) / W), (LIN + 2 + (v * NH - 2) / (OUT - 4) * (BAND - LIN - 4)) / NH)


def clasp(x, y, z, tilt):  # a gold disc with a boss, lying on the shoulder
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.06, radius2=0.053, depth=0.025)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.032, radius2=0.021, depth=0.021, matrix=__import__("mathutils").Matrix.Translation((0, 0, 0.021)))
    uvc = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uvc].uv = ((CLASP + 32 + co.x / 0.064 * 28) / W, (LIN + 32 + co.y / 0.064 * 28) / NH)
    m = bpy.data.meshes.new("fermoir"); bm.to_mesh(m); bm.free()
    o = bpy.data.objects.new("fermoir", m); bpy.context.scene.collection.objects.link(o)
    o.location = (x, y, z); o.rotation_euler = tilt; o.scale = (K, K, K)
    m.materials.append(mat)
    for p in m.polygons: p.use_smooth = True
    return o


# where the yoke's front edge rests on each shoulder
clasps = []
for sgn in (-1, 1):
    c = int(round((0.5 + sgn * 0.33) * COLS))
    x, y, z = grid[0, c]
    clasps.append(clasp(x, y - 0.007 * K, z + 0.014 * K, (-0.55, sgn * 0.25, 0)))

# --- its paint: team blue, the folds' lights and shadows, a lighter band along the hem
L, A = W, OUT  # along its length (columns), across it (rows)
s = (np.arange(L) + 0.5) / L
a = (np.arange(A) + 0.5) / A
SS, AA = np.meshgrid(s, a)
rng = np.random.default_rng(7)


def soft(nx, ny, amp):  # brush strokes running down it: coarse noise, stretched along the cape
    g = rng.random((ny + 1, nx + 1))
    xi = SS * nx; yi = AA * ny
    x0 = np.floor(xi).astype(int).clip(0, nx - 1); y0 = np.floor(yi).astype(int).clip(0, ny - 1)
    fx = xi - x0; fy = yi - y0
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
    top = g[y0, x0] * (1 - fx) + g[y0, x0 + 1] * fx
    bot = g[y0 + 1, x0] * (1 - fx) + g[y0 + 1, x0 + 1] * fx
    return (top * (1 - fy) + bot * fy - 0.5) * amp


ridge = np.cos(2 * np.pi * FOLDS * AA - 0.55)  # lit on the flank turned to the light
depth = 0.25 + 0.75 * SS ** 1.1  # the folds deepen down it
shade = 0.5 + 0.4 * ridge * depth
shade -= 0.25 * (1 - np.clip(SS / 0.15, 0, 1))  # in the shoulders' shadow at the top
shade -= 0.12 * np.clip((np.abs(AA - 0.5) - 0.42) / 0.08, 0, 1)  # its sides turning away
shade += soft(10, 14, 0.12) + soft(40, 30, 0.05)
shade = np.clip(shade, 0, 1)
deep = np.array([0.02, 0.045, 0.27]); light = np.array([0.2, 0.37, 0.95])  # the team blue (Thor's; models.ts teamSkin)
col = deep + (light - deep) * shade[..., None]
HEM0 = 0.955  # the hem band: a lighter cloth, a dark seam above it
band = SS > HEM0
seam = (SS > HEM0 - 0.006) & ~band

over = opt("motif")
if over:
    o = bpy.data.images.load(over); O = np.array(o.pixels[:], np.float32).reshape(o.size[1], o.size[0], 4)[:A, :L]
    col = col * (1 - O[..., 3:]) + O[..., :3] * O[..., 3:]
uw = under.astype(np.float64)  # softened, sampled between the grid's points (cell by cell it came out as steps)
for _ in range(2):
    p_ = np.pad(uw, 1, mode="edge"); uw = (p_[:-2, 1:-1] + p_[2:, 1:-1] + p_[1:-1, :-2] + p_[1:-1, 2:] + 2 * uw) / 6
fr, fc = np.clip(SS * ROWS, 0, ROWS - 1e-6), np.clip(AA * COLS, 0, COLS - 1e-6)
r0, c0 = fr.astype(int), fc.astype(int); tr, tc = fr - r0, fc - c0
uwt = (uw[r0, c0] * (1 - tr) * (1 - tc) + uw[r0 + 1, c0] * tr * (1 - tc) + uw[r0, c0 + 1] * (1 - tr) * tc
       + uw[r0 + 1, c0 + 1] * tr * tc)
k_ = np.clip((uwt - 0.3) * 2.5, 0, 1)[..., None]
col = col * (1 - k_) + deep * 1.3 * k_  # the hair's cast shadow, a deep blue (a grey patch read as a stain)
B[:A, :, :3] = col
lining = opt("doublure")
lin = np.array([float(t) for t in lining.split(",")]) if lining else None
# the lining: its own colour, or the outside's blue a little darker, its folds' shading kept
fold_l = 0.75 + 0.25 * np.cos(2 * np.pi * FOLDS * (np.arange(BAND - LIN) + 0.5) / (BAND - LIN))[:, None]
B[LIN:BAND, :CLASP, :3] = (lin if lin is not None else deep * 1.6) * fold_l[..., None]  # (a deep lining: lighter, it showed through the hair's gaps)
# the clasps' gold: bright in its middle, a dark ring, a lit rim
cy, cx = np.mgrid[0:64, 0:64]; rr = np.hypot(cx - 32, cy - 32) / 28
gold = np.array([0.95, 0.74, 0.28]) * (1.05 - 0.45 * np.clip(rr, 0, 1))[..., None]
gold = np.where(((rr > 0.55) & (rr < 0.68))[..., None], np.array([0.45, 0.28, 0.06]), gold)
B[LIN:LIN + 64, CLASP:, :3] = np.clip(gold, 0, 1)
glow_over = opt("lueur")
if glow_over and nglow:
    o = bpy.data.images.load(glow_over); E = np.array(o.pixels[:], np.float32).reshape(o.size[1], o.size[0], 4)[:A, :L]
    G[:A, :, :3] = E[..., :3] * E[..., 3:]
nbase.pixels.foreach_set(B.ravel()); nbase.pack()
bsdf.inputs["Base Color"].links[0].from_node.image = nbase
if nglow:
    nglow.pixels.foreach_set(G.ravel()); nglow.pack()
    bsdf.inputs["Emission Color"].links[0].from_node.image = nglow
for img in (base, glow):
    if img: bpy.data.images.remove(img)
for img in (nbase, nglow):
    if img: img.name = img.name.split(".")[0]

# --- joined to the body; marked `_cape` for the rig
n_body = len(me.vertices)
n_cape = len(cm.vertices)
bpy.ops.object.select_all(action="DESELECT")
cape.select_set(True); body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
bpy.ops.object.select_all(action="DESELECT")
for c in clasps: c.select_set(True)
body.select_set(True)
bpy.ops.object.join()
me = body.data
mark = np.zeros(len(me.vertices), np.float32); mark[n_body:n_body + n_cape] = 1
me.attributes.new("_cape", "FLOAT", "POINT").data.foreach_set("value", mark)
# the clasps on the chest, none of them on the arms (the robe's mark: godrig.ts)
robe = np.zeros(len(me.vertices), np.float32); me.attributes["_ROBE"].data.foreach_get("value", robe)
robe[n_body + n_cape:] = 1
me.attributes["_ROBE"].data.foreach_set("value", robe)
if "_HAIR" in me.attributes: me.attributes.remove(me.attributes["_HAIR"])  # (its work done: the game reads no such mark)
print("cape vertices", int(mark.sum()), "of", len(mark), "top", round(ZT * K, 3), "hem", round(ZH * K, 3), "mid", round(float(mid * K), 3), flush=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
