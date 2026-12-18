"""Osiris v10 (validated 15/12) made ready for the game's rig (render/godrig.ts RIGS.osiris), its shape and paint kept:
- `_arm`: each arm's skin from the shoulder to the fist, its gold cuff and its fist (the common fist), whole on its arm
  bone (eased in over the shoulder's top); the arm is found along its posed bones (osirispose.py's joints), the
  vertices facing out from that line only, so the chest and flanks it rests against stay with the body;
- `_robe`: the blue apron before the legs and the gold tail behind them, below the belt, onto the skirt's panels;
then exported with these marks and the textures as they are (JPEG). The game file is then meshopt-compressed
(gltf-transform meshopt), its textures left at their size.
Usage: Blender -b --factory-startup -P osirisjeu.py -- osiris-corps-v10.glb out.glb [debug.png prefix]"""
import sys, bpy, numpy as np

a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
me = body.data
P = np.array([body.matrix_world @ v.co for v in me.vertices])
N = np.array([(body.matrix_world.to_3x3() @ v.normal).normalized() for v in me.vertices])
mi = np.zeros(len(P), int)
for pg in me.polygons:
    for v in pg.vertices: mi[v] = pg.material_index
names = [m.name for m in me.materials]
fist = np.isin(mi, [i for i, n in enumerate(names) if n.startswith("poing")])
cuff = np.isin(mi, [i for i, n in enumerate(names) if n == "or-manchette"])

# The posed arms (Blender frame, facing -y): shoulder, elbow, wrist, from osirispose.py and its godfist arguments (v9).
ARMS = {"R": ((-0.361, 0.057, 2.2), (-0.393, -0.142, 1.840), (-0.258, -0.271, 1.709)),
        "L": ((0.354, 0.044, 2.2), (0.428, -0.104, 1.819), (0.275, -0.217, 1.692))}

def seg(p, a, b):
    """Distance to the segment a-b, the nearest point on it and how far along it (0..1)."""
    a, b = np.array(a), np.array(b); d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    q = a + t[:, None] * d
    return np.linalg.norm(p - q, axis=1), q, t

smooth = lambda e0, e1, x: (lambda u: u * u * (3 - 2 * u))(np.clip((x - e0) / (e1 - e0), 0, 1))
arm = np.zeros(len(P))
for side, (S, E, W) in ARMS.items():
    sx = -1 if side == "R" else 1
    du, qu, tu = seg(P, S, E)
    df, qf, _ = seg(P, E, W)
    up = du < df
    d = np.where(up, du, df)
    q = np.where(up[:, None], qu, qf)
    out = np.einsum("ij,ij->i", N, P - q) / np.maximum(d, 1e-6)  # the vertex facing away from the bone's line
    r = np.where(up, 0.15, 0.135)
    w = (1 - smooth(r * 0.8, r, d)) * smooth(-0.1, 0.25, out) * (np.sign(P[:, 0]) == sx)
    w *= np.where(up, smooth(0.05, 0.3, tu), 1.0)  # eased in below the shoulder's top: the pads stay on the body
    w[(fist | cuff) & (np.sign(P[:, 0]) == sx)] = 1
    arm = np.maximum(arm, w)
arm[mi == 0] *= ~((np.abs(P[mi == 0, 0]) < 0.2) & (P[mi == 0, 2] < 1.62))  # nothing of the apron
robe = ((np.abs(P[:, 0]) < 0.16) & (P[:, 1] < -0.15) & (P[:, 2] > 0.6) & (P[:, 2] < 1.66)) | \
       ((np.abs(P[:, 0]) < 0.09) & (P[:, 1] < -0.05) & (P[:, 2] > 0.6) & (P[:, 2] < 1.02)) | \
       ((np.abs(P[:, 0]) < 0.13) & (P[:, 1] > 0.08) & (P[:, 2] > 0.6) & (P[:, 2] < 1.3))
# painted gold or blue, not the white wrappings of the legs between and behind them
img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.name == "Image_0")
iw, ih = img.size; px = np.empty(iw * ih * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(ih, iw, 4)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
tx = px[np.clip((uv[:, 1] % 1) * ih, 0, ih - 1).astype(int), np.clip((uv[:, 0] % 1) * iw, 0, iw - 1).astype(int), :3]
rgb = np.zeros((len(P), 3)); cnt = np.zeros(len(P))
np.add.at(rgb, lv, tx); np.add.at(cnt, lv, 1); rgb /= np.maximum(cnt, 1)[:, None]
painted = ((rgb[:, 0] - rgb[:, 2] > 0.2) & (rgb[:, 0] > rgb[:, 1])) | (rgb[:, 2] - rgb[:, 0] > 0.15)
region = robe & (mi == 0)
robe = region & painted
# its pale-lit patches filled in: a vertex of the region most of whose neighbours are marked
ev = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", ev); ev = ev.reshape(-1, 2)
for _ in range(4):
    on = np.zeros(len(P)); tot = np.zeros(len(P))
    for i, j in ((0, 1), (1, 0)):
        np.add.at(on, ev[:, i], robe[ev[:, j]]); np.add.at(tot, ev[:, i], 1)
    robe = robe | (region & (on >= 0.5 * np.maximum(tot, 1)))
print("osirisjeu arm", int((arm > 0.5).sum()), "robe", int(robe.sum()), "of", len(P), flush=True)

for name, v in (("_arm", arm), ("_robe", robe.astype(float))):
    at = me.attributes.new(name, "FLOAT", "POINT"); at.data.foreach_set("value", v.astype(np.float32))

if len(a) > 2:
    # a debug look: arm marks red, robe blue, on a plain grey body
    col = me.color_attributes.new("dbg", "FLOAT_COLOR", "POINT")
    c = np.tile([0.6, 0.6, 0.6, 1.0], (len(P), 1))
    c[:, 0] += 0.4 * arm; c[:, 1] -= 0.4 * arm; c[:, 2] -= 0.4 * arm
    c[robe, 2] = 1; c[robe, 0] = 0.2
    col.data.foreach_set("color", c.ravel().astype(np.float32))
    m = bpy.data.materials.new("dbg"); m.use_nodes = True
    an = m.node_tree.nodes.new("ShaderNodeVertexColor"); an.layer_name = "dbg"
    m.node_tree.links.new(an.outputs[0], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    for i in range(len(me.materials)): me.materials[i] = m
    import math
    from mathutils import Vector
    sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "Standard"
    sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun); sun.data.energy = 3
    sun.rotation_euler = (math.radians(40), 0, math.radians(-20))
    sc.render.resolution_x, sc.render.resolution_y = 800, 1100
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.3
    for tag, ang in (("face", 0), ("profil", 90), ("dos", 180), ("34", 45)):
        r_ = math.radians(ang); dv = Vector((math.sin(r_), -math.cos(r_), 0))
        cam.location = Vector((0, 0, 1.55)) + dv * 10; cam.rotation_euler = (math.radians(90), 0, r_)
        sun.rotation_euler = (math.radians(40), 0, r_ - math.radians(20))
        sc.render.filepath = f"{a[2]}-{tag}.png"; bpy.ops.render.render(write_still=True)
else:
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                              export_attributes=True)
    print("->", dst)
