"""The gods' common fist (règles de posture des dieux, xcraft-revues/dieux/regles-posture-dieux.md, part 1): a god's
hand, whatever Meshy made of it, cut off at the wrist and replaced by Odin v7's own fist (the user 15/12 on two built
fists: « Il ne ressemble pas au poing d'Odin. Reprend le. »), the mould godfist-odin.glb (godfist_gabarit.py):
- set on the accessory: the shaft along --axis through the fist's middle, as Gungnir goes through Odin's; the fist is
  closed and full, the shaft inside it (nothing of it may come out between the fingers or by the back of the hand:
  counted, `shaft_out`);
- sized to the god's hand (--hand), widened round the shaft if the shaft is thicker than Gungnir is in Odin's fist;
- turned about the shaft so that it comes out of the forearm as Odin's does; what the forearm's angle to the shaft
  differs from Odin's is printed (`wrist_bend`): past MAX_DEV turn the forearm in the god's own script, never the fist
  (« Si c'est le cas, on réoriente la main et l'avant-bras ; on ne triche pas sur la géométrie »);
- its painted texture kept, its colour carried to the god's skin (or glove): the old hand's lighter texels (or
  --colour, sRGB 0-1); a left hand is Odin's mirrored.
The new vertices take the marks (`_arm`, `_fore`, ...) and vertex-group weights of the old hand's nearest vertex, so
godrig.ts procRig and skinned rigs move them as before; the fist has a material of its own, "poing".
Usage: Blender -b --factory-startup -P godfist.py -- in.glb out.glb --side=right --elbow=x,y,z --wrist=x,y,z
         --axis=x,y,z --radius=r [--hand=L] [--object=name] [--colour=r,g,b] [--mould=godfist-odin.glb] [--keep=mark]
  Blender coordinates (z up, the god facing -y, his right at -x). --wrist: where his sleeve or bracer ends; --axis:
  the shaft's way toward the thumb's end; --hand: his open hand's length (default 0.108 of his height). Writes out.json
  beside out.glb: the grip's middle (where the shaft goes), the shaft's axis, the fingers' way, the scale."""
import sys, os, json, math, bpy, bmesh, numpy as np
from mathutils import Vector, Quaternion
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, dst = ARGS[:2]
opt = dict(a[2:].split("=", 1) for a in ARGS[2:] if a.startswith("--"))
vec = lambda k: np.array([float(x) for x in opt[k].split(",")])
SIDE = opt.get("side", "right")
ELBOW, WRIST, AXIS, R = vec("elbow"), vec("wrist"), vec("axis"), float(opt["radius"])
MOULD = opt.get("mould", os.path.join(os.path.dirname(os.path.abspath(__file__)), "godfist-odin.glb"))
MAX_DEV = 30.0  # degrees the wrist may bend off Odin's (a real wrist: about 25 to 35)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if "object" in opt: body = bpy.data.objects[opt["object"]]
else:  # the mesh with most vertices near the wrist
    body = max(meshes, key=lambda o: int((np.linalg.norm(np.array([o.matrix_world @ v.co for v in o.data.vertices]) - WRIST, axis=1) < 0.3).sum()))
M = np.array(body.matrix_world); Mi = np.linalg.inv(M)
me = body.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
VW = V @ M[:3, :3].T + M[:3, 3]
H = VW[:, 2].max() - VW[:, 2].min()
L = float(opt.get("hand", 0.108 * H))

# --- the mould
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=MOULD)
fist = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
info = json.loads(fist.data.get("godfist") or fist.get("godfist"))
fm = fist.data
FV = np.empty(len(fm.vertices) * 3); fm.vertices.foreach_get("co", FV); FV = FV.reshape(-1, 3)
G = np.array(fist.matrix_world)[:3, :3]
FV = FV @ G.T  # (glTF's y-up undone: the mould's own frame)
# Odin's smooth normals, per vertex: glTF's are stored as they are, they would not turn with the fist
FN = np.empty(len(fm.loops) * 3); fm.corner_normals.foreach_get("vector", FN); FN = FN.reshape(-1, 3)
LV = np.empty(len(fm.loops), np.int64); fm.loops.foreach_get("vertex_index", LV)
VN = np.zeros((len(fm.vertices), 3)); np.add.at(VN, LV, FN)
fist.matrix_world.identity()
wrist_t, fore_t = np.array(info["wrist"]), np.array(info["forearm"])
# widened round the shaft if this one is thicker than Gungnir in Odin's fist
k = max(1.0, R / (info["radius"] * L))
loc = FV * [L * k, L * k, L]
wrist_l = wrist_t * [L * k, L * k, L]

# --- its frame here: the shaft along the axis, the forearm coming out of it at Odin's angle as near as may be
F = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
W = AXIS / np.linalg.norm(AXIS)
Fp = F - (F @ W) * W
if np.linalg.norm(Fp) < 1e-6: raise SystemExit("--axis lies along the forearm: no fist can hold it so")
Fp /= np.linalg.norm(Fp)
phi = math.atan2(fore_t[1], fore_t[0])  # the mould's forearm off its fingers' way, about the shaft
D = np.array(Quaternion(Vector(W), -phi if SIDE == "right" else phi) @ Vector(Fp))
N = np.cross(D, W) if SIDE == "right" else np.cross(W, D)  # (a left fist: Odin's mirrored)
bend = abs(math.degrees(math.acos(np.clip(F @ W, -1, 1)) - math.acos(np.clip(fore_t[2], -1, 1))))
B = np.stack([D, N, W], 1)
grip = WRIST - B @ wrist_l
FVW = loc @ B.T + grip
fm.vertices.foreach_set("co", (FVW @ Mi[:3, :3].T + Mi[:3, 3]).ravel())
if SIDE != "right": fm.flip_normals()
A = Mi[:3, :3] @ B @ np.diag([L * k, L * k, L]) @ G  # (the mould's coordinates to the body's)
VN = VN @ np.linalg.inv(A)  # (normals by the inverse transpose: scaled, widened, mirrored alike)
VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-9)
fm.update(); GN = np.empty(len(fm.vertices) * 3); fm.vertices.foreach_get("normal", GN)
VN *= np.sign(np.sum(VN * GN.reshape(-1, 3))) or 1  # (outward, as the faces: the frame may be a mirror)
fm.normals_split_custom_set_from_vertices([tuple(n) for n in VN])
fm.update()
fist.matrix_world = body.matrix_world

# the shaft must stay inside: points on its surface, along the fist's middle half, found outside its skin
bmf = bmesh.new(); bmf.from_mesh(fm); bmf.transform(body.matrix_world); bvh = BVHTree.FromBMesh(bmf)
zs = (FVW - grip) @ W; z0, z1 = np.percentile(zs, 20), np.percentile(zs, 80)
e1 = D; e2 = np.cross(W, e1)
out_n = tot = 0
for z in np.linspace(z0, z1, 9):
    for a in np.linspace(0, 2 * math.pi, 16, endpoint=False):
        p = grip + W * z + R * (math.cos(a) * e1 + math.sin(a) * e2)
        tot += 1
        odd = 0
        for d in (W, -W, N, -N, D):  # (inside by the parity of crossings; not toward the open wrist)
            n_, o_ = 0, Vector(p)
            while True:
                hit = bvh.ray_cast(o_, Vector(d))
                if hit[0] is None: break
                n_ += 1; o_ = hit[0] + Vector(d) * 1e-5
            odd += n_ % 2
        out_n += odd * 2 <= 5
bmf.free()

# --- the old hand: past the wrist, near the forearm's line
rel = VW - WRIST
along = rel @ F
radial = np.linalg.norm(rel - np.outer(along, F), axis=1)
ring = (np.abs(along) < 0.03 * L) & (radial < 0.35 * L)
RW = float(np.percentile(radial[ring], 70)) if ring.sum() > 8 else 0.17 * L
gone = (along > 0) & (along < 1.6 * L) & (radial < 0.6 * L + 0.4 * along)
gone |= (along > -0.2 * L) & (along <= 0) & (radial > 1.15 * RW) & (radial < 0.5 * L)  # (bits of the old hand sticking out by the wrist)
arm = next((a for a in me.attributes if a.name.lower() == "_arm" and a.domain == "POINT"), None)
if arm:  # (marked arms: nothing else goes, the skirt or the torso near the fist)
    av = np.empty(len(me.vertices), np.float32); arm.data.foreach_get("value", av); gone &= av > 0.5
if "keep" in opt:  # (--keep=_FORE: a mark never cut, the bracer or sleeve whole with its rim; the fist comes out of it)
    kp = next((a for a in me.attributes if a.name.lower() == opt["keep"].lower() and a.domain == "POINT"), None)
    if kp:
        kv_ = np.empty(len(me.vertices), np.float32); kp.data.foreach_get("value", kv_); gone &= kv_ <= 0.5
hand_idx = np.flatnonzero(gone)
kd = KDTree(len(hand_idx))
for j, i in enumerate(hand_idx): kd.insert(Vector(VW[i]), j)
kd.balance()
nearest = np.array([hand_idx[kd.find(Vector(p))[1]] for p in FVW])

# --- its colour carried to the god's: the old hand's lighter texels (sRGB as stored), the mould's alike
def base_image(mat):
    """The image feeding the base colour (not the glow's, the roughness's or the normals')."""
    pb = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat and mat.node_tree else None
    n = pb.inputs["Base Color"].links[0].from_node if pb and pb.inputs["Base Color"].links else None
    while n is not None and n.type != "TEX_IMAGE": n = next((i.links[0].from_node for i in n.inputs if i.links), None)
    if n is None: return None
    if not n.image.has_data: n.image.reload()
    return n.image

def pixels(img):
    w_, h_ = img.size; px = np.empty(w_ * h_ * 4, np.float32); img.pixels.foreach_get(px); return px.reshape(h_, w_, 4)

def lit(mesh, img, sel=None):
    """The median of the lighter texels a mesh's corners show (Meshy's shading is baked in: the median reads dark)."""
    px = pixels(img); h_, w_ = px.shape[:2]
    uv = np.empty(len(mesh.loops) * 2); mesh.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    if sel is not None:
        lv = np.empty(len(mesh.loops), np.int64); mesh.loops.foreach_get("vertex_index", lv); uv = uv[sel[lv]]
    tx = px[np.clip((uv[:, 1] % 1) * h_, 0, h_ - 1).astype(int), np.clip((uv[:, 0] % 1) * w_, 0, w_ - 1).astype(int), :3]
    lum = tx @ [0.3, 0.59, 0.11]
    return np.median(tx[lum >= np.percentile(lum, 60)], 0)

fimg = base_image(fm.materials[0])
ref = lit(fm, fimg)
if "colour" in opt: target = np.array([float(x) for x in opt["colour"].split(",")])
else:
    gimg = base_image(me.materials[0]) if me.materials else None
    skin = gone & (along > 0.15 * L)  # (the hand itself, past the cuff's edge)
    target = lit(me, gimg, skin) if gimg and me.uv_layers and skin.any() else ref
px = pixels(fimg)
# one even tint: the texture's light and shade only (its own hues would leave patches), carried to the target
Y = np.array([0.3, 0.59, 0.11])
px[..., :3] = np.clip((px[..., :3] @ Y / max(float(ref @ Y), 1e-3))[..., None] * target, 0, 1)
fimg.pixels.foreach_set(px.ravel()); fimg.update(); fimg.pack()
fm.materials[0].name = "poing"
print("godfist colour", np.round(target, 3).tolist(), "from", np.round(ref, 3).tolist(), flush=True)

# its marks and weights, the old hand's nearest vertex's
for a in me.attributes:
    if a.domain == "POINT" and a.data_type == "FLOAT" and a.name.startswith("_"):
        src_v = np.empty(len(me.vertices), np.float32); a.data.foreach_get("value", src_v)
        fm.attributes.new(a.name, "FLOAT", "POINT").data.foreach_set("value", src_v[nearest])
if body.vertex_groups:
    for g in body.vertex_groups: fist.vertex_groups.new(name=g.name)
    for kk, i in enumerate(nearest):
        for ge in me.vertices[i].groups:
            fist.vertex_groups[body.vertex_groups[ge.group].name].add([kk], ge.weight, "REPLACE")
if body.parent: fist.parent = body.parent; fist.matrix_world = body.matrix_world
for mod in body.modifiers:
    if mod.type == "ARMATURE": fist.modifiers.new("Armature", "ARMATURE").object = mod.object
if me.uv_layers and fm.uv_layers: fm.uv_layers.active.name = me.uv_layers.active.name  # (joined: one UV map)

# the old hand off; the fist into the body
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in hand_idx], context="VERTS"); bm.to_mesh(me); bm.free()
bpy.ops.object.select_all(action="DESELECT"); fist.select_set(True); body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()

bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_apply=True,
                          export_attributes=True)
res = {"grip": grip.tolist(), "axis": W.tolist(), "fingers": D.tolist(), "back": N.tolist(), "radius": R, "hand": L,
       "widened": round(k, 3), "wrist_bend": round(bend, 1), "wrist_bend_ok": bend <= MAX_DEV,
       "shaft_out": f"{out_n}/{tot}", "hand_removed": int(len(hand_idx))}
json.dump(res, open(dst.rsplit(".", 1)[0] + ".json", "w"), indent=1)
print("godfist", json.dumps(res), "->", dst, flush=True)
