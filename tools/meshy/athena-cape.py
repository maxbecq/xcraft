"""Athena's cape (board B3, the user 14/12), a real piece of cloth as Thor's (thornouveau-cape.py, of which this is a copy
set to her frame: 3.6 high, her collar at 2.72, her hem a hand above the ground, her shoulders narrower and the cape
flaring to the hem as the board draws it, no clasps: the board's pauldrons hide its top). Opaque, a little thick, a
few broad vertical folds, a lighter band along the hem, painted matte in the team blue (models.ts teamSkin), marked
`_cape` for godrig.ts procRig.
Runs on athena-prep.py's output (or athena-assemble.py's).
Usage: Blender -b --factory-startup -P athena-cape.py -- in.glb out.glb [--doublure=r,g,b] [--dos=0.4]"""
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
    if o.data.materials and o.data.materials[0].name != "meshy": continue  # (crest, spear, shield: on images of their own)
    uv = o.data.uv_layers.active.data
    a = np.empty(len(uv) * 2); uv.foreach_get("uv", a); a = a.reshape(-1, 2)
    a[:, 1] = BAND / NH + a[:, 1] * S
    uv.foreach_set("uv", a.ravel())

# --- the body's back, read off the mesh (Blender frame: z up, -y the front, +y behind)
me = body.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
arm = np.zeros(len(V), np.float32)
if "_ARM" in me.attributes: me.attributes["_ARM"].data.foreach_get("value", arm)
ZT, ZH = 2.6, 0.16  # (v3 body: its shoulders lower) from the collar to a hand above the ground
torso = V[(arm < 0.5) & ~((np.abs(V[:, 0]) > 0.33) & (V[:, 2] > 1.55) & (V[:, 2] < 2.85)) & (V[:, 2] < ZT + 0.12)]  # (v3: not the hair over the nape, which held it up as a collar)
DROP = 0.12  # its top edge falling from the collar over the shoulders
ROUND = 0.2  # and curving down at its corners, round as a shoulder
ROWS, COLS = 30, 44
FOLDS = 3.5
# (v17, « fluidifier un peu ses drapés »: --fluide, a finer grid, folds of uneven widths swaying gently down it, the
# robe kept off softly and the whole smoothed; its paint's folds follow the same sway)
FLUIDE = "--fluide" in args
if FLUIDE: ROWS, COLS = 60, 88
def phase(u, v):  # a fold's phase across it (u) at v down it
    if not FLUIDE: return 2 * np.pi * FOLDS * u
    w = u + 0.035 * np.sin(2 * np.pi * 1.5 * u + 0.7) + 0.02 * np.sin(2 * np.pi * 2.6 * u + 2.1)  # widths uneven
    return 2 * np.pi * FOLDS * w + 1.3 * np.sin(2 * np.pi * 0.7 * v + 1.2) * (0.3 + 0.7 * v)  # swaying, more below
# the band's rows: the outside, then the lining and the clasps' gold side by side
OUT, LIN = 440, 448
CLASP = W - 64
mid = 0.0  # (her torso is on x = 0, athena-prep.py; the median of her gown and hair leant it to her right)
# (--dos=0.4) how far out from the spine the back sets the cape's clearance and its yoke rests on the body: on the
# armour of board 5 the pauldrons' backs held it off the back as a panel, and its yoke climbing over them tore its top
# edge (the vigie, 10/12); beyond, the cape tucks under them, its sides kept off the body by the push below
DOS = float(opt("dos") or 9)


def half(v):  # half its width: the shoulders' breadth, flaring to the hem
    return 0.4 + 0.36 * v ** 0.85


def behind(z, x0, x1):  # the body's furthest back within x0..x1 about height z
    sel = torso[(np.abs(torso[:, 2] - z) < 0.08) & (torso[:, 0] > x0) & (torso[:, 0] < x1)]
    return sel[:, 1].max() if len(sel) else None


grid = np.zeros((ROWS + 1, COLS + 1, 3))
clear = -1e9; clears = []
for r in range(ROWS + 1):
    v = r / ROWS
    z = ZT + (ZH - ZT) * v
    hw = half(v)
    b = behind(z, mid - min(hw, DOS), mid + min(hw, DOS))
    clear = max(clear - 0.012 * 30 / ROWS, b if b is not None else clear)  # never coming back in much further down
    clears.append(clear)
if FLUIDE:  # its fall down the back one smooth curve, not a step at each row (still nowhere nearer than the body)
    cl = np.array(clears)
    for _ in range(12): cl = np.maximum(cl, np.convolve(np.pad(cl, 2, mode="edge"), np.ones(5) / 5, "valid"))
    clears = cl.tolist()
for r in range(ROWS + 1):
    v = r / ROWS
    z = ZT + (ZH - ZT) * v
    hw = half(v); clear = clears[r]
    for c in range(COLS + 1):
        u = c / COLS
        X = (u - 0.5) * 2
        x = mid + X * hw
        t_ = min(1.0, max(0.0, (abs(X) - 0.55) / 0.45))
        zt = ZT - DROP * X * X - ROUND * (1 - math.sqrt(1 - t_ * t_))  # (v9b, fiche §3: its corners rounded over the shoulders, not square)
        z = zt + (ZH - zt) * v
        fold = math.cos(phase(u, v)) * ((0.035 + 0.15 * v ** 0.9) if FLUIDE else (0.025 + 0.13 * v ** 1.1))  # (fluide: rounder, from higher up)
        y = clear + 0.05 + 0.1 * v - 0.26 * X * X * (0.35 + 0.65 * v) + fold
        near = behind(z, x - 0.1, x + 0.1)  # its sides, wrapping round, kept off the robe
        if near is not None and FLUIDE:  # (a soft max: the robe's bumps not printed on it as kinks)
            k_ = 0.04; y = 0.5 * (y + near + 0.075 + math.sqrt((y - near - 0.075) ** 2 + k_ * k_))
        elif near is not None: y = max(y, near + 0.075)  # its thickness (0.03, laid inward) and a clear gap: at 0.04 the robe's white showed through its folds' hollows as buttons (the vigie, 10/12)
        grid[r, c] = (x, y, z)

# Its yoke: the top edge carried forward over the shoulders (seen from above, as the game's camera does, a cape
# starting behind them left their tops bare), resting on them; at the neck it stays at its back.
YOKE = 4
lid = torso


def surface(x, y):  # the body's top there
    sel = lid[(np.abs(lid[:, 0] - x) < 0.07) & (np.abs(lid[:, 1] - y) < 0.07)]
    return sel[:, 2].max() if len(sel) else None


yoke = np.zeros((YOKE, COLS + 1, 3))
for c in range(COLS + 1):
    x0, y0, z0 = grid[0, c]
    side = min(1.0, max(0.0, (abs(x0 - mid) - 0.16) / 0.24))
    # (at the neck it comes up to it too: the robe's white collar showed in a jagged line over its edge)
    yf = y0 - (y0 - 0.1) * side * side * (3 - 2 * side) - 0.05 - 0.1 * (1 - side)
    for k in range(YOKE):
        t = (YOKE - k) / YOKE  # the first row the furthest forward
        y = y0 + (yf - y0) * t
        top = surface(x0, y) if abs(x0 - mid) < DOS and abs(x0 - mid) < 0.55 * half(0) else None  # (v9b: its corners not lifted onto the pauldrons, square there: they round under them)
        z = max(z0, top + 0.035) if top is not None else z0
        yoke[k, c] = (x0, y, z)
if DOS < 9:  # its top edge clean (the vigie, 10/12: resting on the armour's collar it came out torn): smoothed across
    for _ in range(8):
        p = np.pad(yoke, ((0, 0), (1, 1), (0, 0)), mode="edge")
        yoke[:, :, 1:] = (p[:, :-2, 1:] + 2 * yoke[:, :, 1:] + p[:, 2:, 1:]) / 4
grid = np.concatenate([yoke, grid])
ROWS += YOKE
# (v9b, fiche §3: seen from the side, its top met its back at a right angle, a rigid box: the rows from the yoke's
# middle to a few below rounded across, each column on its own)
for _ in range(10):
    g = grid[1:YOKE + 6]
    grid[2:YOKE + 5, :, 1:] = (g[:-2, :, 1:] + 2 * g[1:-1, :, 1:] + g[2:, :, 1:]) / 4

# Its sides nowhere closer to the robe than its thickness and a little (the vigie, 10/12: in 3/4 back a column of the robe's
# white showed through its side, as buttons): each point below the yoke too near the body (arms apart), or inside it,
# set out along the body's surface normal.
from mathutils import Vector
from mathutils.bvhtree import BVHTree
keep = np.ones(len(V), bool) if not arm.any() else arm < 0.5
idx = np.cumsum(keep) - 1
tris = [[int(idx[i]) for i in p.vertices] for p in me.polygons if all(keep[i] for i in p.vertices)]
tree = BVHTree.FromPolygons([Vector(v) for v in V[keep]], tris)
GAP = 0.065  # the cape 0.03 thick, laid inward of these points
def push():
    n = 0
    for r in range(YOKE, ROWS + 1):
        for c in range(COLS + 1):
            if abs(grid[r, c][0] - mid) < 0.26: continue  # its back clear already (pushed there, it dented)
            q = Vector(grid[r, c])
            loc, nrm, _i, d = tree.find_nearest(q)
            if loc is None: continue
            if nrm.dot(q - loc) < 0 or d < GAP:
                grid[r, c] = loc + nrm * GAP; n += 1
    return n
if FLUIDE:  # smoothed below the yoke, across and down (its outline kept: y only)
    for _ in range(4):
        g = grid[YOKE + 2:]
        p = np.pad(g, ((1, 1), (1, 1), (0, 0)), mode="edge")
        g[1:-1, 1:-1, 1] = (p[:-2, 1:-1, 1] + p[2:, 1:-1, 1] + p[1:-1, :-2, 1] + p[1:-1, 2:, 1] + 4 * g[:, :, 1])[1:-1, 1:-1] / 8
# pushed point by point it dented: the push spread over its neighbours (a soft swell), then pushed again to be sure
start = grid.copy()
pushed = push() if not FLUIDE else 0  # (fluide: no push, it creased the cloth at her right hip; the robe tucked under it below instead)
delta = grid - start
for _ in range(12 if FLUIDE else 6):  # (its grid twice as fine: spread as far)
    p = np.pad(delta, ((1, 1), (1, 1), (0, 0)), mode="edge")
    soft = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 2 * delta) / 6
    delta = np.where(np.abs(soft) > np.abs(delta), soft, delta)
delta[:YOKE] = 0
grid = start + delta
print("cape points set off the robe", pushed, flush=True)  # (v16: no second push, bare, after the smoothing: it creased the cape open at her right hip; the robe is tucked under it below instead)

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
sol = cape.modifiers.new("epaisseur", "SOLIDIFY"); sol.thickness = 0.03; sol.offset = -1; sol.use_rim = True
sol.thickness = 0.015; sol.use_quality_normals = True  # (v10: « ici un bug dans la cape »: 0.03 thick, its inner shell came through its outside where it wraps round her flank at the spear arm)
bpy.context.view_layer.objects.active = cape
bpy.ops.object.modifier_apply(modifier="epaisseur")
cm.materials.append(mat)
# its inside and its rim on the lining's rows: the faces turned towards the body (from a point inside it, under the
# collar, its outside faces away)
uvd = cm.uv_layers.active.data
for p in cm.polygons:
    # (solidify keeps the outside's faces first, then its inner shell and rim: told apart by their place, the test
    # against a point inside the body made by Thor's shape took strips of her outside for the inside)
    if p.index < n_out: continue
    for li in p.loop_indices:
        u, v = uvd[li].uv
        uvd[li].uv = (min(u, (CLASP - 8) / W), (LIN + 2 + (v * NH - 2) / (OUT - 4) * (BAND - LIN - 4)) / NH)


def clasp(x, y, z, tilt):  # a gold disc with a boss, lying on the shoulder
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.085, radius2=0.075, depth=0.035)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.045, radius2=0.03, depth=0.03, matrix=__import__("mathutils").Matrix.Translation((0, 0, 0.03)))
    uvc = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uvc].uv = ((CLASP + 32 + co.x / 0.09 * 28) / W, (LIN + 32 + co.y / 0.09 * 28) / NH)
    m = bpy.data.meshes.new("fermoir"); bm.to_mesh(m); bm.free()
    o = bpy.data.objects.new("fermoir", m); bpy.context.scene.collection.objects.link(o)
    o.location = (x, y, z); o.rotation_euler = tilt
    m.materials.append(mat)
    for p in m.polygons: p.use_smooth = True
    return o


clasps = []  # (none: the board's pauldrons hide its top)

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


ridge = np.cos(phase(AA, SS) - 0.55)  # lit on the flank turned to the light
depth = 0.25 + 0.75 * SS ** 1.1  # the folds deepen down it
shade = 0.5 + 0.4 * ridge * depth
shade -= 0.25 * (1 - np.clip(SS / 0.15, 0, 1))  # in the shoulders' shadow at the top
shade -= 0.12 * np.clip((np.abs(AA - 0.5) - 0.42) / 0.08, 0, 1)  # its sides turning away
shade += soft(10, 14, 0.12) + soft(40, 30, 0.05)
shade = np.clip(shade, 0, 1)
deep = np.array([0.02, 0.045, 0.27]); light = np.array([0.2, 0.37, 0.95])
col = deep + (light - deep) * shade[..., None]
HEM0 = 0.955  # the hem band: a lighter cloth, a dark seam above it
band = SS > HEM0
seam = (SS > HEM0 - 0.006) & ~band
trim = np.array([0.36, 0.55, 1.0]) * (0.9 + 0.1 * ridge[..., None])
col = np.where(band[..., None], trim, col)
col = np.where(seam[..., None], deep * 0.8, col)
over = opt("motif")
if over:
    o = bpy.data.images.load(over); O = np.array(o.pixels[:], np.float32).reshape(o.size[1], o.size[0], 4)[:A, :L]
    col = col * (1 - O[..., 3:]) + O[..., :3] * O[..., 3:]
B[:A, :, :3] = col
lining = opt("doublure")
lin = np.array([float(t) for t in lining.split(",")]) if lining else None
# the lining: its own colour, or the outside's blue a little darker, its folds' shading kept
fold_l = 0.75 + 0.25 * np.cos(2 * np.pi * FOLDS * (np.arange(BAND - LIN) + 0.5) / (BAND - LIN))[:, None]
B[LIN:BAND, :CLASP, :3] = (lin if lin is not None else deep + (light - deep) * 0.4) * fold_l[..., None]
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
# (v16, « petit défaut dans la cape »: below the shoulders the robe came out through it at her hips, between its grid
# points: the robe tucked forward under it there, a soft dent spread round each such point; the cape not moved)
Wm = np.array(body.matrix_world); Wi = np.linalg.inv(Wm)
P_ = np.array([v.co[:] for v in me.vertices]) @ Wm[:3, :3].T + Wm[:3, 3]
cap_ = mark > 0.5
ci_ = np.flatnonzero(cap_); ix_ = -np.ones(len(P_), int); ix_[ci_] = np.arange(len(ci_))
ctree = BVHTree.FromPolygons([Vector(v) for v in P_[ci_]],
                             [[int(ix_[i]) for i in p.vertices] for p in me.polygons if all(cap_[i] for i in p.vertices)])
cand = np.flatnonzero(~cap_ & (robe > 0.5) & (P_[:, 2] > ZH) & (P_[:, 2] < 2.3) & (P_[:, 1] > 0.0))
need = {}
for i in cand:
    h = ctree.ray_cast(Vector(P_[i]), Vector((0, -1, 0)), 0.3)  # the cape nearer the body than this point: it is out
    if h[0] is not None: need[int(i)] = h[3] + 0.035  # (in under its inner face, and a little)
if need:
    src_ = np.array(list(need)); dep_ = np.array([need[i] for i in src_])
    near_ = np.flatnonzero(~cap_ & (robe > 0.5) & (P_[:, 1] > -0.1))
    dy = np.zeros(len(P_))
    for i, d in zip(src_, dep_):
        r = np.linalg.norm(P_[near_] - P_[i], axis=1)
        dy[near_] = np.maximum(dy[near_], d * np.clip(1 - r / 0.07, 0, 1) ** 2 * (3 - 2 * np.clip(1 - r / 0.07, 0, 1)))
    mv = np.flatnonzero(dy > 0)
    for i in mv:
        q = P_[i] - np.array([0, dy[i], 0])
        me.vertices[int(i)].co = Vector((Wi[:3, :3] @ q + Wi[:3, 3]))
    me.update()
    print("robe tucked under the cape", len(need), "points out, moved", len(mv), "max", round(float(dep_.max()), 3), flush=True)
print("cape vertices", int(mark.sum()), "of", len(mark), "top", ZT, "hem", ZH, "mid", round(float(mid), 3), flush=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
