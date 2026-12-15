"""Apollon B put together (the user, 15/12: the accessories « modéliser à part et ensuite les réassocier au corps avec
Blender »): the body with its cape (apollonb.py, apollonb-cape.py) and his three pieces made apart from their own sheets
(tools/blender/dieux/apollon_b_pieces.py), each a node of its own:
- "arc": the lyre-bow upright in his right fist (-x), its grip's middle in the fist, its strings toward his body, its
  face to the front as on board B;
- "carquois": the quiver on his back over the cape, its top leaning over his left shoulder (+x) as on the board;
- "laurier": the wreath on his curls, its front on the brow, its back higher.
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
arc = piece("arc")
# (its grip through the fist's middle, a little toward the knuckles' side, in front)
place(arc, Matrix.Translation(Vector((fist[0] + 0.01, fist[1] - 0.01, fist[2] + 0.03))))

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

# The wreath: on his curls, its ring round the head a little out from the hair at the brow
lau = piece("laurier")
head = B_[B_[:, 2] > 3.05]
hz = 3.34  # (the hairline over the brow: at 3.22 it sat on his eyes)
band = head[np.abs(head[:, 2] - hz) < 0.05]
cx, cy = band[:, 0].mean(), band[:, 1].mean()
rad = np.percentile(np.hypot(band[:, 0] - cx, band[:, 1] - cy), 90)
S = (rad + 0.012) / 0.24  # its ring was made 0.24 round (apollon_b_pieces.py)
place(lau, Matrix.Translation(Vector((cx, cy, hz - 0.02))) @ Matrix.Scale(S, 4))
# then fitted to his curls angle by angle (the head is longer than wide: a round ring stood off his brow and out of the
# curls at the temples like horns): each point's distance from the head's axis scaled so that the ring lies on the hair
# at its own angle and height
HZ = np.arange(3.1, 3.62, 0.02); HA = np.radians(np.arange(-180, 181, 10))
hr = np.zeros((len(HZ), len(HA)))
ang = np.arctan2(head[:, 1] - cy, head[:, 0] - cx); rr_ = np.hypot(head[:, 0] - cx, head[:, 1] - cy)
for i, z in enumerate(HZ):
    for j, a in enumerate(HA):
        d = np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi)
        sel = (np.abs(head[:, 2] - z) < 0.03) & (d < np.radians(12))
        hr[i, j] = rr_[sel].max() if sel.any() else np.nan
for i in range(len(HZ)):  # gaps (its crown's top) from the row below
    if np.isnan(hr[i]).any(): hr[i] = np.where(np.isnan(hr[i]), hr[i - 1] if i else rad, hr[i])
R0 = 0.24 * S
lv = lau.data.vertices
for v in lv:
    x, y, z = v.co
    a = math.atan2(y - cy, x - cx); r = math.hypot(x - cx, y - cy)
    i = int(np.clip(round((z - HZ[0]) / 0.02), 0, len(HZ) - 1)); j = int(round((math.degrees(a) + 180) / 10))
    k = (hr[i, j] + 0.012) / R0
    v.co = Vector((cx + (x - cx) * k, cy + (y - cy) * k, z))
lau.data.update()
print("wreath at", np.round([cx, cy, hz], 3).tolist(), "head radius", round(float(rad), 3), "scale", round(S, 3), flush=True)

bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(dst)[0] + ".blend")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
