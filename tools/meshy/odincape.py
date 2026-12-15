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
Usage: Blender -b --factory-startup -P odincape.py -- in.glb out.glb [--haut=neck] [--echelle=k]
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

# --- the cape made to measure (the vigie 15/12 on v2: « la cape est trop derrière lui alors que sur l'image en deux
# dimensions, elle recouvre pleinement ses épaules et ses bras », « Ce rebond n'est pas très beau. Il faudrait que la
# cape tombe d'un coup », cut where it met the hair, the armour through it). Each column hangs about a vertical axis
# behind his chest at an angle th (0 straight behind, +-90 his sides): from its top edge, on the shoulders or just
# under the hair, it follows the body as seen from above (the furthest out of everything above it, the arms
# included, the right forearm held forward with the spear left out), then falls in one straight line to the hem,
# never nearer than GAP; at the top it reaches over the shoulders' fronts, where the clasps hold it.
from mathutils import Vector
me = body.data
K = float(opt("taille") or 4.0) / 2.95  # (the clasps' size and the lining's test, made at Hadès's)
VO = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", VO); VO = VO.reshape(-1, 3)
def attr(n):
    a_ = np.zeros(len(VO), np.float32)
    if n in me.attributes: me.attributes[n].data.foreach_get("value", a_)
    return a_ > 0.5
hair, fore = attr("_HAIR"), attr("_FORE")
CY = 0.05  # the axis, Blender y (+y behind)
NECK = float(opt("haut") or 3.12)  # nothing above this but the head
ZH = 0.23  # the hem, a hand above the ground
GAP = 0.045  # its outside this far off the body (0.022 K thick, laid inward)
ROWS, COLS = 56, 112
FOLDS = 5


def drape(u, v):
    """Its folds across it (u 0..1) down it (v 0..1), 0..1 (the user on v3: « ça manque de finesse et de drapé et
    d'ondulation »): five broad folds and twelve fine ones between, narrow crests and broad hollows as cloth falls,
    their line wavering a little down it."""
    w = u + 0.006 * np.sin(2 * np.pi * (0.8 * v + 2 * u))  # (a faster, wider waver read as painted squiggles)
    g = lambda x: (0.5 + 0.5 * np.cos(x)) ** 1.6
    return 0.62 * g(2 * np.pi * FOLDS * w) + 0.38 * g(2 * np.pi * 12 * w + 1.3)


def amp_main(v): return np.clip((v - 0.08) / 0.92, 0, 1) ** 1.1
mid = 0.0
OUT, LIN = 440, 448
CLASP = W - 64
P = VO[~hair & (VO[:, 2] < NECK) & ~(fore & (VO[:, 0] < 0))]
pth = np.degrees(np.arctan2(P[:, 0], P[:, 1] - CY)); pr = np.hypot(P[:, 0], P[:, 1] - CY)
TH = np.arange(-140, 141, 2.0); ZB = np.arange(0.0, NECK + 0.05, 0.05)
hull = np.zeros((len(TH), len(ZB)))
ti = np.clip(np.rint((pth + 140) / 2).astype(int), 0, len(TH) - 1); zi = np.clip(np.rint(P[:, 2] / 0.05).astype(int), 0, len(ZB) - 1)
for dt in (-2, -1, 0, 1, 2):  # (each point over a few degrees: none slips between two columns)
    np.maximum.at(hull, (np.clip(ti + dt, 0, len(TH) - 1), zi), pr)
over = np.maximum.accumulate(hull[:, ::-1], axis=1)[:, ::-1]  # the furthest out of all above, from above
top = np.array([ZB[np.flatnonzero(hull[i] > 0)].max() if (hull[i] > 0).any() else NECK for i in range(len(TH))])
lookup = lambda th, zz: np.interp(zz, ZB, over[int(np.clip(round((th + 140) / 2), 0, len(TH) - 1))])
# its top edge: the shoulders' top, or just under the locks it would run into (those lying within its layer: the
# bulk of the hair stands further out and lies over it; counting every lock, it left the tunic bare by the hair)
H_ = VO[hair]
hth = np.degrees(np.arctan2(H_[:, 0], H_[:, 1] - CY)); hr = np.hypot(H_[:, 0], H_[:, 1] - CY)
hit = np.array([hr[i] < lookup(hth[i], H_[i, 2]) + GAP + 0.03 for i in range(len(H_))], bool)
low = np.full(len(TH), 9.0)
for d_ in (-2, -1, 0, 1, 2):
    np.minimum.at(low, np.clip(np.rint((hth[hit] + 140) / 2).astype(int) + d_, 0, len(TH) - 1), H_[hit, 2])
cut = np.where(np.abs(TH) < 35, np.minimum(top, low - 0.03), top + 0.04)  # (cut under the locks only down the back's middle,
# where the hair hangs lowest; elsewhere it lies on the shoulders and the locks are laid over it, below)
for _ in range(10): cut = np.minimum(cut, (np.roll(cut, 2) + np.roll(cut, 1) + cut + np.roll(cut, -1) + np.roll(cut, -2)) / 5)  # (a clean edge, never higher; on the shoulders a little over their top: the armour's edges came through it as shards)
print("hair locks in its way", int(hit.sum()), "of", len(H_), flush=True)
SLOPE = 0.15  # its flare, outward per unit down
SH = 0.18  # the shoulders: its top this far down follows the body, below it falls straight


def thmax(v):  # its reach round him: over the shoulders' front at the top, his sides lower down
    t = min(1.0, v / 0.14); return 92 + 20 * (1 - t * t * (3 - 2 * t))


grid = np.zeros((ROWS + 1, COLS + 1, 3))
for c in range(COLS + 1):
    U = c / COLS * 2 - 1
    for r in range(ROWS + 1):
        v = r / ROWS
        th = U * thmax(v)
        zt = float(np.interp(th, TH, cut))
        z = zt + (ZH - zt) * v
        grid[r, c] = (th, z, 0)
# the radius: on the shoulders as the body above, then a straight fall no nearer than the body anywhere below
for c in range(COLS + 1):
    ths, zs = grid[:, c, 0], grid[:, c, 1]
    rr = np.array([lookup(t, z) for t, z in zip(ths, zs)]) + GAP
    zt = zs[0]; zsh = zt - SH
    k0 = int(np.argmin(np.abs(zs - zsh)))
    # a gentle flare (SLOPE) from the shoulders' own reach, set out only where a point below asks it (an arm, a hand)
    # and never in again after (the user on v4, « La cape doit tomber plus tôt et s'écarter moins des épaules »: the
    # whole fall had been set out as far as the hands needed, from the shoulders down)
    dz = zs[k0] - zs
    rs = rr[:k0 + 1].max()
    for k in range(ROWS + 1):
        rr[k] = max(rr[:k + 1].max(), rs + SLOPE * max(dz[k], 0)) if k > k0 else max(rr[:k + 1].max(), rr[k])
    for _ in range(6):  # (the bend where an arm sets it out eased down it, never in)
        p_ = np.pad(rr, 1, mode="edge"); rr = np.maximum(rr, (p_[:-2] + 2 * rr + p_[2:]) / 4)
    grid[:, c, 2] = rr
# across, the radii and slopes eased (no column standing out), never brought in
rad = grid[:, :, 2]
for _ in range(8):
    p_ = np.pad(rad, ((0, 0), (1, 1)), mode="edge"); rad = np.maximum(rad, (p_[:, :-2] + 2 * rad + p_[:, 2:]) / 4)
# broad vertical folds, outward only, deepening down it
vv = (np.arange(ROWS + 1) / ROWS)[:, None]; uu = (np.arange(COLS + 1) / COLS)[None, :]
deep = np.clip((vv - 0.15) / 0.85, 0, 1) ** 1.1
UU, VV = np.broadcast_arrays(uu, vv)
rad = rad + drape(UU, VV) * (0.012 + 0.16 * amp_main(VV)) * (VV > 0.05)
# the hem waving with the folds: their crests a little lower, their hollows higher
hem = np.clip((VV - 0.9) / 0.1, 0, 1) ** 2
grid[:, :, 1] = grid[:, :, 1] - hem * 0.1 * (drape(UU, VV) - 0.5)
TT = np.radians(grid[:, :, 0])
grid = np.stack([rad * np.sin(TT), CY + rad * np.cos(TT), grid[:, :, 1]], -1)
print("cape made to measure: top at the back", round(float(np.interp(0, TH, cut)), 3), "at the shoulders",
      round(float(np.interp(80, TH, cut)), 3), "hem radius", round(float(rad[-1].min()), 3), "..", round(float(rad[-1].max()), 3), flush=True)

bm = bmesh.new()
vs = [[bm.verts.new(grid[r, c]) for c in range(COLS + 1)] for r in range(ROWS + 1)]
uvl = bm.loops.layers.uv.new("UVMap")
for r in range(ROWS):
    for c in range(COLS):
        f = bm.faces.new((vs[r][c], vs[r][c + 1], vs[r + 1][c + 1], vs[r + 1][c]))
        for loop, (rr_, cc) in zip(f.loops, ((r, c), (r, c + 1), (r + 1, c + 1), (r + 1, c))):
            # the band lies along the cape: its length across the atlas, its width up the band
            loop[uvl].uv = ((rr_ / ROWS) * 0.998 + 0.001, (2 + (OUT - 4) * cc / COLS) / NH)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
cm = bpy.data.meshes.new("cape"); bm.to_mesh(cm); bm.free()
cape = bpy.data.objects.new("cape", cm); bpy.context.scene.collection.objects.link(cape)
for p in cm.polygons: p.use_smooth = True
# facing out, away from the axis
if np.mean([p.normal.x * p.center.x + p.normal.y * (p.center.y - CY) for p in cm.polygons]) < 0: cm.flip_normals()
n_out = len(cm.polygons)

from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
# His long hair laid over the cape's outside: each hair vertex within reach of it, in front of it or inside it, set out
# along its normal to HG beyond it, the shift spread over the hair's neighbours (else the locks tore at its edge)
HG = 0.04
ctree = BVHTree.FromPolygons([Vector(p) for p in grid.reshape(-1, 3)],
                             [[int(f.vertices[j]) for j in range(4)] for f in cm.polygons])
delta = np.zeros_like(VO)
# (the mass of it down his back only: the stray locks on his shoulders, laid out, stood off it as dark slivers; they go
# under it with the armour, below)
thv = np.degrees(np.arctan2(VO[:, 0], VO[:, 1] - CY))
hair = hair & (np.abs(thv) < 45)
for i in np.flatnonzero(hair > 0.5):
    loc, nrm, _i, d = ctree.find_nearest(Vector(VO[i]))
    if loc is None or d > 0.3: continue
    if nrm.x * loc.x + nrm.y * (loc.y - CY) < 0: nrm = -nrm  # its outside faces away from the axis
    dv = Vector(VO[i]) - loc; sd = dv.dot(nrm)
    if d > 0.01 and abs(sd) / d < 0.9: continue  # past its edge (above its collar, on the head): left as it is
    if sd < HG: delta[i] = np.array(nrm * (HG - sd))
# the hair moved whole (its locks are loose parts, thick: pushed vertex by vertex, the outer ones stayed and the cape
# came through them): each hair vertex takes the largest push near it, fading with distance (into the head above)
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
# and the armour under it kept AG inside it on his back and shoulders, where it moves (the arms swing, the cape hangs
# on its own chain): its shoulder pieces came through it behind his shoulders in game (the user 15/12: « des bouts de
# son armure qui passent à travers la cape derrière son épaule »)
AG = 0.07
tucked = 0
for i in np.flatnonzero(~hair & (VO[:, 2] > 2.3) & (VO[:, 2] < NECK) & ~(fore & (VO[:, 0] < 0))):
    if abs(math.degrees(math.atan2(VO[i, 0], VO[i, 1] - CY))) > 100: continue  # (its front: the cape's edges)
    # out from the axis through it: the cape this far beyond it (inside), or just behind it (come through)
    out_ = Vector((VO[i, 0], VO[i, 1] - CY, 0)).normalized()
    hit = ctree.ray_cast(Vector(VO[i]), out_, AG)
    back = ctree.ray_cast(Vector(VO[i]), -out_, 0.3) if hit[0] is None else (None,) * 4
    gap = hit[3] if hit[0] is not None else -back[3] if back[0] is not None else None
    if gap is not None and gap < AG: delta[i] = np.array(-out_ * (AG - gap)); tucked += 1
print("armour tucked under the cape", tucked, flush=True)
VO += delta
# under the hair the cape painted in its shadow: through the gaps between the locks its blue showed in patches
laid = np.flatnonzero((np.linalg.norm(delta, axis=1) > 1e-4) & hair)  # (only the hair laid on it: what stayed under is hidden)
kh = KDTree(len(laid))
for j, i in enumerate(laid): kh.insert(Vector(VO[i]), j)
kh.balance()
under = np.array([[kh.find(Vector(grid[r, c]))[2] < 0.08 for c in range(COLS + 1)] for r in range(ROWS + 1)])
me.vertices.foreach_set("co", VO.ravel()); me.update()
# the faces torn long between a lock laid out and a neighbour left in (dark shards standing off the shoulders, 15/12)
# dropped: the cape is under them
V0 = VO - delta
bm2 = bmesh.new(); bm2.from_mesh(me); bm2.faces.ensure_lookup_table()
torn = []
for f in bm2.faces:
    ids = [v.index for v in f.verts]
    a0 = max(np.linalg.norm(V0[ids[i]] - V0[ids[i - 1]]) for i in range(len(ids)))
    a1 = max(np.linalg.norm(VO[ids[i]] - VO[ids[i - 1]]) for i in range(len(ids)))
    if a1 > 0.05 and a1 > 2.5 * a0: torn.append(f)
bmesh.ops.delete(bm2, geom=torn, context="FACES_ONLY"); bm2.to_mesh(me); bm2.free(); me.update()
print("torn faces dropped", len(torn), flush=True)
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
    away = c.x * p.normal.x + (c.y - CY) * p.normal.y  # (its outside faces away from the axis)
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
    c = 1 if sgn < 0 else COLS - 1  # at its front corners, on the shoulders' front
    x, y, z = grid[1, c]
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


# lit as its folds are made (drape): crests lighter, the flank turned to the light lit, the other in shadow
Fd = drape(AA, SS); dF = np.gradient(Fd, axis=0) * A
depth = 0.25 + 0.75 * SS ** 1.1  # the folds deepen down it
shade = 0.5 + (0.24 * (Fd - 0.45) + 0.16 * np.tanh(-dF * 0.5)) * depth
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
print("cape vertices", int(mark.sum()), "of", len(mark), "hem", ZH, flush=True)

# at the game's size (`--echelle=k`, about the feet): the old Odin's, Gungnir's point at 4.0
k_ = float(opt("echelle") or 1)
if k_ != 1:
    for o in bpy.context.scene.objects:
        if o.parent is None: o.scale *= k_; o.location *= k_
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
