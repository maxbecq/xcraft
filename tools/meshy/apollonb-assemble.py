"""Apollon B put together (the user, 15/12: the accessories « modéliser à part et ensuite les réassocier au corps avec
Blender »): the body with its cape (apollonb.py, apollonb-cape.py) and his three pieces made apart from their own sheets
(tools/blender/dieux/apollon_b_pieces.py), each a node of its own:
- "arc-jeu": the bow of the Apollon in game (apollonb-jeu.py; the user on v1, 15/12: « enlever l'arc, reprendre celui
  du modèle existant »), upright in his right fist (-x), its grip's middle in the fist;
- "carquois": the quiver on his back over the cape, its top leaning over his left shoulder (+x) as on the board;
- "disque-jeu": the sun shield of the Apollon in game (« de même pour le disque solaire »), on his back behind his
  head where the board has its sun disc. No wreath (« sans les lauriers »).
Writes out.glb and out.blend (the editable source).
Usage: Blender -b --factory-startup -P apollonb-assemble.py -- corps-cape.glb pieces_dir out.glb"""
import sys, math, os, bpy, numpy as np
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


def place(o, M):
    o.data.transform(M); o.data.update()


# The right fist: his hand's lowest points out at -x, their middle (the fist closed round the bow's grip)
hand = B_[(B_[:, 0] < -0.5) & (B_[:, 2] > 1.0) & (B_[:, 2] < 1.9)]  # (above the knees: a few stray points lie at the ground)
zlo = hand[:, 2].min()
fist = hand[hand[:, 2] < zlo + 0.18].mean(0)
print("right fist", np.round(fist, 3).tolist(), flush=True)
arc = piece("arc-jeu")
# (its middle, its grip, through the fist's middle)
place(arc, Matrix.Translation(Vector((fist[0], fist[1], fist[2] + 0.03))))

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
# (its middle at his neck's height, on his axis; the board's 0.83 across, the game's 0.87), its sun facing out behind
# him, past the quiver and the cape it hangs behind
sun = piece("disque-jeu")
DZ = 2.97
S_ = np.array([v.co[:] for v in sun.data.vertices]); half = np.ptp(S_[:, 0]) / 2
behind = np.r_[B_, C_, Q]
behind = behind[(np.abs(behind[:, 0]) < half) & (np.abs(behind[:, 2] - DZ) < half)]
dy = behind[:, 1].max() - S_[:, 1].min() + 0.02
place(sun, Matrix.Translation(Vector((0.0, dy, DZ))))
print("sun disc at y", round(float(dy), 3), flush=True)

bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(dst)[0] + ".blend")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
