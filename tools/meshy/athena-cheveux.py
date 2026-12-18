"""Athena's hair painted anew (v13, the user on v12: « Améliorer la texture des cheveux »): Meshy left it near black and
flat; the board draws it indigo, in long strands with a lighter blue-violet sheen. Her hair's faces (Meshy's dark blue
paint, over the shoulders) take a material of their own, `cheveux`: an image of vertical strands, mapped round her head
(u: the angle round the head's axis, its seam down the back's middle; v: the height), so the strands fall straight down.
Runs on athena-cape.py's output, before athena-assemble.py.
Usage: Blender -b --factory-startup -P athena-cheveux.py -- in.glb out.glb"""
import sys, math, bpy, numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
me = body.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
co = co @ np.array(body.matrix_world)[:3, :3].T + np.array(body.matrix_world)[:3, 3]
vil = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vil)
uv0 = me.uv_layers[0]
uvl = np.empty(len(me.loops) * 2); uv0.data.foreach_get("uv", uvl); uvl = uvl.reshape(-1, 2)
mat0 = me.materials[0]
base = mat0.node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
W, H = base.size
bp = np.empty(W * H * 4, np.float32); base.pixels.foreach_get(bp); bp = bp.reshape(H, W, 4)
lc = bp[np.clip((uvl[:, 1] * H).astype(int), 0, H - 1), np.clip((uvl[:, 0] * W).astype(int), 0, W - 1), :3]
hl = (lc[:, 2] >= lc[:, 0]) & (lc.max(1) < 0.35)  # (dark and blue, as athena-visage.py tells her hair)

ls = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_start", ls)
lt = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", lt)
mi = np.empty(len(me.polygons), int); me.polygons.foreach_get("material_index", mi)
cen = np.array([co[vil[s:s + t]].mean(0) for s, t in zip(ls, lt)])
hf = np.array([hl[s:s + t].all() for s, t in zip(ls, lt)]) & (mi == 0) & (cen[:, 2] > 2.3) & (np.abs(cen[:, 0]) < 0.45)
print("hair faces", int(hf.sum()), "of", len(hf), flush=True)

# --- the image: vertical strands, indigo, their tones from a periodic noise across, a sheen band near the crown
TW, TH = 1024, 1024
rng = np.random.default_rng(13)
x = np.arange(TW) / TW
vv = (np.arange(TH) + 0.5) / TH
n = np.zeros((TH, TW))
for k in range(12, 200, 3):  # (periodic across: no seam down her back)
    ph, a = rng.uniform(0, 2 * math.pi), (12 / k) ** 0.8 * rng.uniform(0.5, 1.0)
    wav = 0.004 * np.sin(2 * math.pi * (vv * rng.uniform(1, 3)) + ph)[:, None]  # (strands a little wavy down)
    n += a * np.cos(2 * math.pi * k * (x[None, :] + wav) + ph)
n = (n - n.mean()) / n.std()
t = np.clip(0.45 + 0.2 * n, 0, 1)
dark, mid, light = np.array([12, 10, 26]) / 255, np.array([30, 26, 60]) / 255, np.array([74, 70, 132]) / 255  # (v13b: the first, lighter, read lilac)
tex = np.where(t[..., None] < 0.62, dark + (mid - dark) * (t / 0.62)[..., None],
               mid + (light - mid) * ((t - 0.62) / 0.38)[..., None])
sheen = 1 + 0.35 * np.exp(-((vv - 0.8) / 0.06) ** 2)[:, None, None]  # (v: 1 at the hair's top, under the dome)
ends = 1 - 0.25 * np.clip((0.15 - vv) / 0.15, 0, 1)[:, None, None]  # (its ends a little darker)
tex = np.clip(tex * sheen * ends, 0, 1)
im = bpy.data.images.new("athena_cheveux", TW, TH)
im.pixels.foreach_set(np.concatenate([tex, np.ones((TH, TW, 1))], 2).astype(np.float32).ravel()); im.pack()

# --- its UVs: round the head's axis
ul = me.uv_layers.new(name="cheveux")
hz = co[vil[np.concatenate([np.arange(s, s + t) for s, t in zip(ls[hf], lt[hf])])], 2]
Z0, Z1 = hz.min(), hz.max()
XC, YC = 0.0, 0.03
U = np.empty(len(me.loops)); Vv = np.empty(len(me.loops))
p = co[vil]
U[:] = np.arctan2(p[:, 0] - XC, -(p[:, 1] - YC)) / (2 * math.pi) + 0.5  # (front 0.5, the seam down the back)
Vv[:] = (p[:, 2] - Z0) / (Z1 - Z0)
for s, t_ in zip(ls[hf], lt[hf]):
    u = U[s:s + t_]
    if u.max() - u.min() > 0.5: U[s:s + t_] = np.where(u < 0.5, u + 1, u)
uvn = np.stack([U, Vv], 1).ravel()
ul.data.foreach_set("uv", uvn)
me.uv_layers.active = uv0; uv0.active_render = True

hm = mat0.copy(); hm.name = "cheveux"; nt = hm.node_tree
tn = nt.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node
tn.image = im; tn.interpolation = "Linear"
un = nt.nodes.new("ShaderNodeUVMap"); un.uv_map = "cheveux"; nt.links.new(un.outputs["UV"], tn.inputs["Vector"])
bs = nt.nodes["Principled BSDF"]
if bs.inputs["Emission Color"].links: nt.links.remove(bs.inputs["Emission Color"].links[0])  # (no glow in her hair:
bs.inputs["Emission Strength"].default_value = 0.0  # unlinked, its colour is white)
bs.inputs["Roughness"].default_value = 0.55
me.materials.append(hm); hmi = len(me.materials) - 1
mi[hf] = hmi; me.polygons.foreach_set("material_index", mi)
me.update()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
