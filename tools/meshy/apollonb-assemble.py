"""Apollon B put together (the user, 15/12: the accessories « modéliser à part et ensuite les réassocier au corps avec
Blender »): the body with its cape (apollonb.py, apollonb-cape.py) and his three pieces made apart from their own sheets
(tools/blender/dieux/apollon_b_pieces.py), each a node of its own:
- "arc-jeu": the bow of the Apollon in game (apollonb-jeu.py; the user on v1 and v5, 15/12: « reprendre celui du modèle
  existant »), painted as the game draws it (models.ts leatherBow), upright in his right hand (-x), its grip in the palm;
- "carquois": the quiver on his back over the cape, its top leaning over his left shoulder (+x) as on the board;
- "disque-jeu": the sun shield of the Apollon in game (« de même pour le disque solaire »), on his back behind his
  head where the board has its sun disc, painted as the board's halo. No wreath (« sans les lauriers »).
Writes out.glb and out.blend (the editable source).
Usage: Blender -b --factory-startup -P apollonb-assemble.py -- corps-cape.glb pieces_dir out.glb"""
import sys, math, os, json, bpy, numpy as np
from mathutils import Vector, Matrix, Euler

src, pieces, dst = sys.argv[sys.argv.index("--") + 1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
cape = np.zeros(len(V), np.float32)
if "_CAPE" in body.data.attributes: body.data.attributes["_CAPE"].data.foreach_get("value", cape)
B_ = V[cape < 0.5]  # the body alone
C_ = V[cape > 0.5]


def piece(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(pieces, name + ".glb"))
    new = [o for o in bpy.data.objects if o not in before]
    o = next(o for o in new if o.type == "MESH")
    for x in new:
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    o.parent = None; o.name = name
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def smooth_(t, a, b): x = np.clip((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)


def place(o, M):
    o.data.transform(M); o.data.update()


# The right hand: his hand's points out at -x, above the knees; its lowest the fingertips (Meshy 7.1's v5 hands are open),
# the bow's grip in his palm above them
hand = B_[(B_[:, 0] < -0.5) & (B_[:, 2] > 1.0) & (B_[:, 2] < 1.9)]  # (above the knees: a few stray points lie at the ground)
if len(hand):  # (the A pose; at rest, apollonb-pose.py gives the grip below)
    zlo = hand[:, 2].min()
    fist = hand[(hand[:, 2] > zlo + 0.07) & (hand[:, 2] < zlo + 0.2)].mean(0)
    print("right palm", np.round(fist, 3).tolist(), flush=True)
arc = piece("arc-jeu")


def bow_paint(o):
    """The bow as it is in the game (models.ts leatherBow; the user on v5, 15/12: « Retirer l'arc et reprendre le modèle
    d'arc utilisé actuellement en jeu »): a leather strip wound round its limbs, a tighter darker grip, gold at both tips
    and a ring at each end of the grip; painted in a strip of its own along its length (u tip to tip)."""
    P = np.array([v.co[:] for v in o.data.vertices]); ax = int(np.argmax(np.ptp(P, 0)))
    lo, hi = P[:, ax].min(), P[:, ax].max()
    uv = o.data.uv_layers.new(name="UVMap")
    for lp in o.data.loops:
        uv.data[lp.index].uv = ((P[lp.vertex_index, ax] - lo) / (hi - lo), 0.5)
    N = 2048; bt = (np.arange(N) + 0.5) / N * 2 - 1
    rng = np.random.default_rng(3); grain = rng.random(N)
    wind = np.clip((np.abs((bt * 34) % 1 - 0.5) - 0.32) / 0.12, 0, 1)
    col = (np.array([0.30, 0.16, 0.07]) + (np.array([0.42, 0.24, 0.11]) - np.array([0.30, 0.16, 0.07])) * (grain * 0.5)[:, None]) * (1 - 0.35 * wind)[:, None]
    grip = 1 - np.clip((np.abs(bt) - 0.1) / 0.03, 0, 1)
    gw = np.clip((np.abs((bt * 90) % 1 - 0.5) - 0.38) / 0.08, 0, 1)
    col = col * (1 - grip[:, None]) + (np.array([0.18, 0.09, 0.04]) * (1 - 0.4 * gw)[:, None] * (0.9 + 0.2 * grain)[:, None]) * grip[:, None]
    gold = np.clip(np.clip((np.abs(bt) - 0.84) / 0.02, 0, 1) + np.clip(1 - np.abs(np.abs(bt) - 0.14) / 0.012, 0, 1), 0, 1)
    col = col * (1 - gold[:, None]) + np.array([1.0, 0.72, 0.25]) * gold[:, None]
    img = bpy.data.images.new("arc", N, 4); px = np.ones((4, N, 4), np.float32); px[..., :3] = col[None]
    img.pixels.foreach_set(px.ravel()); img.pack()
    m = o.data.materials[0]; nt = m.node_tree; bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img; nt.links.new(tx.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.0; bsdf.inputs["Roughness"].default_value = 0.62


bow_paint(arc)
# Turned a quarter about the vertical (the board shows its curve from the front, the game's lay edge on), its limbs
# bowing out from him, its grip through his palm
place(arc, Matrix.Rotation(math.radians(90), 4, "Z"))
A_ = np.array([v.co[:] for v in arc.data.vertices]); zc = (A_[:, 2].min() + A_[:, 2].max()) / 2
gx = A_[np.abs(A_[:, 2] - zc) < 0.05, 0].mean(); lx = A_[np.abs(np.abs(A_[:, 2] - zc) - 0.5) < 0.05, 0].mean()
if lx > gx: place(arc, Matrix.Rotation(math.pi, 4, "Z"))  # (the limbs out at -x, away from him)
A_ = np.array([v.co[:] for v in arc.data.vertices])
g_ = A_[np.abs(A_[:, 2] - zc) < 0.05].mean(0)
# his fist at rest (apollonb-pose.py): the grip it closed round, written beside the body
gj = os.path.splitext(src.replace("-cape", ""))[0] + ".json"
gax = None
if os.path.exists(gj):
    gd = json.load(open(gj)); fist = np.array(gd["grip"])
    print("grip from the pose", np.round(fist, 3).tolist(), flush=True)
    if "radius" in gd:
        # the grip thickened to the fist's hole (the fingers closed round a rod of that radius; the game's bow is
        # thinner there), over the dark leather's length, eased into the limbs
        gax = Vector(gd["axis"]); rad = 0.92 * gd["radius"]
        A_ = np.array([v.co[:] for v in arc.data.vertices]); dz = A_[:, 2] - g_[2]
        ctr = A_[np.abs(dz) < 0.02].mean(0)
        k = 1 - smooth_(np.abs(dz), 0.1, 0.17)
        rxy = np.linalg.norm(A_[:, :2] - ctr[:2], axis=1)
        half = np.maximum(np.ptp(A_[np.abs(dz) < 0.02][:, :2], 0).max() / 2, 1e-3)
        sc = 1 + k * (rad / half - 1)
        A_[:, :2] = ctr[:2] + (A_[:, :2] - ctr[:2]) * sc[:, None]
        for v, p in zip(arc.data.vertices, A_): v.co = p
        arc.data.update()
        print("bow grip thickened from", round(half, 3), "to", round(rad, 3), flush=True)
place(arc, Matrix.Translation(Vector((-g_[0], -g_[1], -g_[2]))))
if gax is not None: place(arc, Vector((0, 0, 1)).rotation_difference(gax).to_matrix().to_4x4())  # (along the fist's rod)
place(arc, Matrix.Translation(Vector(fist.tolist())))

# The quiver: on his back over the cape, its top over his left shoulder
car = piece("carquois")
TILT = math.radians(22)  # its top toward +x
QX, QZ = 0.14, 2.62  # its body's middle (the board: from behind his left shoulder down to his right flank)
near = np.r_[B_, C_]  # (over the cape, as on the board)
near = near[(np.abs(near[:, 0] - QX) < 0.18) & (np.abs(near[:, 2] - QZ) < 0.5)]
back = np.percentile(near[(near[:, 2] > QZ - 0.2) & (near[:, 2] < 2.85)][:, 1], 75)  # (its upper half, below the curls; past its folds' crests: at the furthest it hung off the cape: the cape flares out lower down, his hair stands further back)
R_ = 0.105  # its radius (the sheet's width at 1.25 high)
M = Matrix.Translation(Vector((QX, back + R_ + 0.02, QZ))) @ Matrix.Rotation(TILT, 4, "Y")  # (its top to +x, his left: checked by its top's x printed below)
place(car, M)
Q = np.array([v.co[:] for v in car.data.vertices])
print("quiver on the back at y", round(float(back), 3), "its top at x", round(float(Q[Q[:, 2].argmax(), 0]), 3), flush=True)

# The sun disc: his shield from the game (apollonb-jeu.py), upright on his back behind his head as the disc on the board
# (its middle at his chin's height, on his axis; the board's 0.83 across, the game's 0.87), past the quiver and the cape
# it hangs behind; painted as the board's halo (the user on v5, 15/12: « Peindre le halo comme sur l'image 2D »): a
# radiant gold, lightest round its middle, soft rays fanning out, a bright rim, glowing a little (its own material
# "halo": the game's "bouclier" look, bronze and cyan, no longer applies)
sun = piece("disque-jeu")
DZ = 3.05
S_ = np.array([v.co[:] for v in sun.data.vertices]); half = np.ptp(S_[:, 0]) / 2
behind = np.r_[B_, C_, Q]
behind = behind[(np.abs(behind[:, 0]) < half) & (np.abs(behind[:, 2] - DZ) < half)]
dy = behind[:, 1].max() - S_[:, 1].min() + 0.02
place(sun, Matrix.Translation(Vector((0.0, dy, DZ))))
print("sun disc at y", round(float(dy), 3), flush=True)
S_ = np.array([v.co[:] for v in sun.data.vertices]); cx, cz = S_[:, 0].mean(), DZ
# v9l: the game's own disc as it is, its bronze and cyan meander kept with its UVs, material "bouclier" (models.ts dresses
# it as the old Apollon's: polished bronze, the LED meander, the glint; the user 16/12: « Reprendre le disque solaire de
# l'actuel Apollon »); APOLLON_DISQUE=halo paints the board's halo as v5 to v9k
HALO = os.environ.get("APOLLON_DISQUE") == "halo"
uvs = sun.data.uv_layers.active.data
for lp in (sun.data.loops if HALO else []):
    x, _y, z = S_[lp.vertex_index]
    uvs[lp.index].uv = ((x - cx) / (2 * half) + 0.5, (z - cz) / (2 * half) + 0.5)
N = 1024; yy, xx = (np.mgrid[0:N, 0:N] + 0.5) / N - 0.5
r = np.hypot(xx, yy) * 2; th = np.arctan2(yy, xx)
rays = 0.5 + 0.5 * np.cos(24 * th)
lum = np.clip(1.0 - 0.38 * r ** 1.4 + 0.07 * (rays - 0.5) * np.clip(r * 2, 0, 1), 0, 1)
inner = np.array([1.0, 0.86, 0.45]); outer = np.array([0.96, 0.58, 0.14])
col = inner + (outer - inner) * np.clip(r, 0, 1)[..., None] ** 1.2
col = col * lum[..., None]
rim = np.clip(1 - np.abs(r - 0.955) / 0.03, 0, 1)
col = col * (1 - 0.6 * rim[..., None]) + np.array([1.0, 0.9, 0.55]) * 0.6 * rim[..., None]
img = bpy.data.images.new("halo", N, N); px = np.ones((N, N, 4), np.float32); px[..., :3] = np.clip(col, 0, 1)
img.pixels.foreach_set(px.ravel()); img.pack()
em = bpy.data.images.new("halo_lueur", N, N); pe = np.ones((N, N, 4), np.float32); pe[..., :3] = np.clip(col * 0.35, 0, 1)
em.pixels.foreach_set(pe.ravel()); em.pack()
hm = bpy.data.materials.new("halo"); hm.use_nodes = True; nt = hm.node_tree
bsdf = nt.nodes["Principled BSDF"]; bsdf.inputs["Roughness"].default_value = 1.0; bsdf.inputs["Metallic"].default_value = 0.0
t1 = nt.nodes.new("ShaderNodeTexImage"); t1.image = img; nt.links.new(t1.outputs["Color"], bsdf.inputs["Base Color"])
t2 = nt.nodes.new("ShaderNodeTexImage"); t2.image = em; nt.links.new(t2.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0
if HALO: sun.data.materials.clear(); sun.data.materials.append(hm)

bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(dst)[0] + ".blend")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
