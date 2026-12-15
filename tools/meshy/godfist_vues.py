"""The close-ups the posture rules ask for (regles-posture-dieux.md, part 4) of a fist made by godfist.py: face, 3/4 and
profile of the god (not of the hand), in colour (EEVEE) and in grey (workbench, no texture: the shape alone), and the
whole god at about his size in game (GAME_PX high, enlarged without smoothing) beside the same view at full size.
The accessory: either one already in the file (--move=name: slid square to its own length until its axis goes through
the fist's grip, its tilt kept) or another file (--prop=file.glb: its long axis laid along the fist's rod, its point at
--prop-at of its length (0.5 by default) on the grip, its bend toward --prop-bend, the fingers' way by default).
Usage: Blender -b --factory-startup -P godfist_vues.py -- god.glb god.json outdir [--move=lance | --prop=arc.glb]"""
import sys, json, math, os, bpy, numpy as np
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, js, outd = ARGS[:3]
opt = dict(a[2:].split("=", 1) for a in ARGS[3:] if a.startswith("--"))
os.makedirs(outd, exist_ok=True)
g = json.load(open(js))
G, AX, FW, L = np.array(g["grip"]), np.array(g["axis"]), np.array(g["fingers"]), g["hand"]
GAME_PX = int(opt.get("game-px", 110))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
verts = lambda o: np.array([o.matrix_world @ v.co for v in o.data.vertices])
if "move" in opt:
    o = bpy.data.objects[opt["move"]]; P = verts(o); c = P.mean(0)
    u = np.linalg.svd(P - c, full_matrices=False)[2][0]
    q = G - c; off = q - u * (q @ u)
    o.matrix_world = Matrix.Translation(Vector(off.tolist())) @ o.matrix_world
if "prop" in opt:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=opt["prop"])
    new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    P = np.concatenate([verts(o) for o in new]); c = P.mean(0)
    u = np.linalg.svd(P - c, full_matrices=False)[2][0]
    s = (P - c) @ u; at = s.min() + float(opt.get("prop-at", 0.5)) * (s.max() - s.min())
    gp = P[np.abs(s - at) < 0.02 * (s.max() - s.min())].mean(0)
    bend = (P[np.argmax(np.abs((P - c) - np.outer(s, u)).sum(1))] - c); bend -= u * (bend @ u)
    to_bend = np.array([float(x) for x in opt["prop-bend"].split(",")]) if "prop-bend" in opt else FW
    to_bend = to_bend - AX * (to_bend @ AX)
    Bs = np.stack([u, bend / np.linalg.norm(bend), np.cross(u, bend / np.linalg.norm(bend))], 1)
    tb = to_bend / np.linalg.norm(to_bend); Bt = np.stack([AX, tb, np.cross(AX, tb)], 1)
    R = Bt @ Bs.T
    Mw = Matrix.Translation(Vector(G.tolist())) @ Matrix(R.tolist()).to_4x4() @ Matrix.Translation(Vector((-gp).tolist()))
    for o in new:
        o.matrix_world = Mw @ o.matrix_world
H = max(verts(o)[:, 2].max() for o in sc.objects if o.type == "MESH")

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
sun.data.energy = 3.0; sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
fill = bpy.data.objects.new("fill", bpy.data.lights.new("fill", "SUN")); sc.collection.objects.link(fill)
fill.data.energy = 1.0; fill.rotation_euler = (math.radians(70), 0, math.radians(150))
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.36, 0.4, 1)
sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
sc.view_settings.view_transform = "Standard"
VIEWS = {"face": (0, -1, 0.15), "34": (-0.7, -0.7, 0.2), "profil": (-1, 0, 0.15)}

def shoot(path, d, centre, scale, px, colour):
    sc.render.engine = "BLENDER_EEVEE" if colour else "BLENDER_WORKBENCH"
    if not colour:
        sh = sc.display.shading; sh.light = "STUDIO"; sh.color_type = "SINGLE"; sh.single_color = (0.7, 0.7, 0.7)
        sh.show_cavity = True; sh.cavity_type = "WORLD"; sh.show_shadows = False
    sc.render.resolution_x = sc.render.resolution_y = px; sc.render.resolution_percentage = 100
    d = Vector(d).normalized(); cam.location = Vector(centre) + d * 20; cam.data.ortho_scale = scale
    cam.data.clip_end = 100; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)

for name, d in VIEWS.items():
    for colour in (True, False):
        shoot(f"{outd}/poing-{name}-{'couleur' if colour else 'gris'}.png", d, G.tolist(), 1.3 * L, 600, colour)
# and from the palm's side and from the thumb's end down the shaft, in grey: does anything of the shaft come out?
BK = np.array(g["back"])
for name, d in (("paume", (-BK + 0.3 * AX).tolist()), ("dessus", (AX + 0.25 * FW).tolist())):
    shoot(f"{outd}/poing-{name}-gris.png", d, G.tolist(), 1.3 * L, 600, False)
# the god at about his size in game, and the same at full size to read it by
whole = [G[0] * 0.5, G[1] * 0.5, H / 2]
shoot(f"{outd}/jeu-petit.png", VIEWS["34"], whole, 1.15 * H, GAME_PX, True)
shoot(f"{outd}/jeu-grand.png", VIEWS["34"], whole, 1.15 * H, 600, True)
print("views ->", outd, flush=True)
