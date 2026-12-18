"""The new Thor's cape, a real piece of cloth (the user, 11/12, after the energy sheet: « tentons la cape simple blender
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
[--doublure=0.7,0.5,0.15] [--dos=0.4] [--col=3.22] [--ourlet=0.34] [--largeur=0.56,0.34] [--bras=0.45,1.6,3.1]
[--epaules=3.36] [--lisse=40] [--fermoirs=0] [--haut=3.05 : --col, Odin's lower collar]"""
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
    if o.data.materials and o.data.materials[0].name == "marteau": continue  # (thorarmure.py: on an image of its own)
    if o.name.startswith("lance"): continue  # (odinarmure.py: Gungnir on images of its own)
    uv = o.data.uv_layers.active.data
    a = np.empty(len(uv) * 2); uv.foreach_get("uv", a); a = a.reshape(-1, 2)
    a[:, 1] = BAND / NH + a[:, 1] * S
    uv.foreach_set("uv", a.ravel())

# --- the body's back, read off the mesh (Blender frame: z up, -y the front, +y behind)
me = body.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
arm = np.zeros(len(V), np.float32)
if "_ARM" in me.attributes: me.attributes["_ARM"].data.foreach_get("value", arm)
# (other gods: --bras=x,z0,z1 the arms' box left out, --col (or --haut) / --ourlet its top and hem, --largeur=a,b its
# half width a + b v^0.85 down it, --epaules the shoulders' top for its yoke; Thor's by default)
BX, BZ0, BZ1 = (float(t) for t in (opt("bras") or "0.45,1.6,3.1").split(","))
torso = V[(arm < 0.5) & ~((np.abs(V[:, 0]) > BX) & (V[:, 2] > BZ0) & (V[:, 2] < BZ1))]
ZT, ZH = float(opt("col") or opt("haut") or 3.22), float(opt("ourlet") or 0.34)  # from the collar to a hand above the ground
HA, HB = (float(t) for t in (opt("largeur") or "0.56,0.34").split(","))
DROP = 0.16  # its top edge falling from the collar over the shoulders
ROWS, COLS = 30, 44
FOLDS = 3.5
# the band's rows: the outside, then the lining and the clasps' gold side by side
OUT, LIN = 440, 448
CLASP = W - 64
mid = np.median(torso[(torso[:, 2] > 0.8) & (torso[:, 2] < 1.6), 0])
# (--dos=0.4) how far out from the spine the back sets the cape's clearance and its yoke rests on the body: on the
# armour of board 5 the pauldrons' backs held it off the back as a panel, and its yoke climbing over them tore its top
# edge (the vigie, 10/12); beyond, the cape tucks under them, its sides kept off the body by the push below
DOS = float(opt("dos") or 9)


def half(v):  # half its width: the shoulders' breadth, flaring to the hem
    return HA + HB * v ** 0.85


def behind(z, x0, x1):  # the body's furthest back within x0..x1 about height z
    sel = torso[(np.abs(torso[:, 2] - z) < 0.08) & (torso[:, 0] > x0) & (torso[:, 0] < x1)]
    return sel[:, 1].max() if len(sel) else None


grid = np.zeros((ROWS + 1, COLS + 1, 3))
floor_ = np.full((ROWS + 1, COLS + 1), -1e9)  # the least y each point may take (off the robe)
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
        fold = math.cos(2 * math.pi * FOLDS * u) * (0.025 + 0.13 * v ** 1.1)
        y = clear + 0.05 + 0.1 * v - 0.26 * X * X * (0.35 + 0.65 * v) + fold
        near = behind(z, x - 0.1, x + 0.1)  # its sides, wrapping round, kept off the robe
        if near is not None: y = max(y, near + 0.075); floor_[r, c] = near + 0.075  # its thickness (0.03, laid inward) and a clear gap: at 0.04 the robe's white showed through its folds' hollows as buttons (the vigie, 10/12)
        grid[r, c] = (x, y, z)

# (--lisse: a robe flaring wide behind and to the sides, Frigg's, set it out in steps column by column: its depth
# smoothed down and across, never closer to the robe than above)
if opt("lisse"):
    Y = grid[..., 1]
    for _ in range(int(opt("lisse"))):
        p = np.pad(Y, 1, mode="edge")
        Y = np.maximum((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 4 * Y) / 8, floor_)
    grid[..., 1] = Y

# Its yoke: the top edge carried forward over the shoulders (seen from above, as the game's camera does, a cape
# starting behind them left their tops bare), resting on them; at the neck it stays at its back.
YOKE = 4
lid = torso[torso[:, 2] < float(opt("epaules") or ZT + 0.14)]  # (3.36 for Thor)


def surface(x, y):  # the body's top there
    sel = lid[(np.abs(lid[:, 0] - x) < 0.07) & (np.abs(lid[:, 1] - y) < 0.07)]
    return sel[:, 2].max() if len(sel) else None


yoke = np.zeros((YOKE, COLS + 1, 3))
for c in range(COLS + 1):
    x0, y0, z0 = grid[0, c]
    side = min(1.0, max(0.0, (abs(x0 - mid) - 0.22) / 0.28))
    # (at the neck it comes up to it too: the robe's white collar showed in a jagged line over its edge)
    yf = y0 - (y0 - 0.1) * side * side * (3 - 2 * side) - 0.05 - 0.1 * (1 - side)
    for k in range(YOKE):
        t = (YOKE - k) / YOKE  # the first row the furthest forward
        y = y0 + (yf - y0) * t
        top = surface(x0, y) if abs(x0 - mid) < DOS else None
        z = max(z0, top + 0.035) if top is not None else z0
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
keep = np.ones(len(V), bool) if not arm.any() else arm < 0.5
idx = np.cumsum(keep) - 1
tris = [[int(idx[i]) for i in p.vertices] for p in me.polygons if all(keep[i] for i in p.vertices)]
tree = BVHTree.FromPolygons([Vector(v) for v in V[keep]], tris)
GAP = 0.065  # the cape 0.03 thick, laid inward of these points
def push():
    n = 0
    for r in range(YOKE, ROWS + 1):
        for c in range(COLS + 1):
            if abs(grid[r, c][0] - mid) < 0.35: continue  # its back clear already (pushed there, it dented)
            q = Vector(grid[r, c])
            loc, nrm, _i, d = tree.find_nearest(q)
            if loc is None: continue
            if nrm.dot(q - loc) < 0 or d < GAP:
                grid[r, c] = loc + nrm * GAP; n += 1
    return n
# pushed point by point it dented: the push spread over its neighbours (a soft swell), then pushed again to be sure
start = grid.copy()
pushed = push()
delta = grid - start
for _ in range(6):
    p = np.pad(delta, ((1, 1), (1, 1), (0, 0)), mode="edge")
    soft = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 2 * delta) / 6
    delta = np.where(np.abs(soft) > np.abs(delta), soft, delta)
delta[:YOKE] = 0
grid = start + delta
print("cape points set off the robe", pushed, "after smoothing", push(), flush=True)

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
bpy.context.view_layer.objects.active = cape
bpy.ops.object.modifier_apply(modifier="epaisseur")
cm.materials.append(mat)
# its inside and its rim on the lining's rows: the faces turned towards the body (from a point inside it, under the
# collar, its outside faces away)
uvd = cm.uv_layers.active.data
for p in cm.polygons:
    c = p.center
    away = (c.x - mid) * p.normal.x + (c.y - 0.05) * p.normal.y + (c.z - min(c.z, 2.9)) * p.normal.z
    if away > 0 and abs(p.normal.length) > 0: continue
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


# where the yoke's front edge rests on each shoulder
clasps = []
for sgn in (() if opt("fermoirs") == "0" else (-1, 1)):  # (--fermoirs=0 : sans, Frigg)
    c = int(round((0.5 + sgn * 0.33) * COLS))
    x, y, z = grid[0, c]
    clasps.append(clasp(x, y - 0.01, z + 0.02, (-0.55, sgn * 0.25, 0)))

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
if clasps:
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
print("cape vertices", int(mark.sum()), "of", len(mark), "top", ZT, "hem", ZH, "mid", round(float(mid), 3), flush=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
