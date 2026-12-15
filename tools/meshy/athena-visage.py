"""Athena's face given a texture of its own (the user, 15/12: « La netteté du visage est toujours problématique », then
« OK » to a face texture apart): Meshy's 2K atlas gave her face some 90 texels across.
render: her paint seen flat from the front in a fixed frame (FRAME), the image a sharper repaint is made from.
apply:  the front of her face given its own material, its UVs her front view in that same frame, its texture the
        repaint (SIZE²), faded into the flat render towards the region's rim and round her eyes, so the seam and the
        eyes' glow stay Meshy's.
Usage: Blender -b --factory-startup -P athena-visage.py -- render base.glb plat.png
       Blender -b --factory-startup -P athena-visage.py -- apply base.glb plat.png net.png out.glb"""
import sys, bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
mode = args[0]
SIZE = 1024
FRAME = dict(x=0.007, z=2.95, s=0.36)  # (her nose's x; chin to brow)
X0, Z0 = FRAME["x"] - FRAME["s"] / 2, FRAME["z"] - FRAME["s"] / 2
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[1])
body = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))

if mode == "render":
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"; sc.display.shading.color_type = "TEXTURE"
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.film_transparent = True
    for m in bpy.data.materials:
        b = m.node_tree and next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b and b.inputs["Base Color"].links: m.node_tree.nodes.active = b.inputs["Base Color"].links[0].from_node
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = FRAME["s"]
    cam.location = (FRAME["x"], -10, FRAME["z"]); cam.rotation_euler = (np.pi / 2, 0, 0)
    sc.render.filepath = args[2]
    bpy.ops.render.render(write_still=True)
    sys.exit(0)

plat_p, net_p, dst = args[2:5]
def load(p):
    im = bpy.data.images.load(p); w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    if (w, h) != (SIZE, SIZE):  # (nearest, the repaint being asked at the same size)
        ys = (np.arange(SIZE) * h / SIZE).astype(int); xs = (np.arange(SIZE) * w / SIZE).astype(int); a = a[ys][:, xs]
    return a
plat, net = load(plat_p), load(net_p)
me = body.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
co = co @ np.array(body.matrix_world)[:3, :3].T + np.array(body.matrix_world)[:3, 3]
vil = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vil)
# her paint at each vertex, to leave out the eyes' glow and the hair
uvl = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uvl); uvl = uvl.reshape(-1, 2)
base = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.size[0] > 1000
            and me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node == n)
W, H = base.size
bp = np.empty(W * H * 4, np.float32); base.pixels.foreach_get(bp); bp = bp.reshape(H, W, 4)
lc = bp[np.clip((uvl[:, 1] * H).astype(int), 0, H - 1), np.clip((uvl[:, 0] * W).astype(int), 0, W - 1), :3]
glow = (lc[:, 2] > 0.55) & (lc[:, 2] > lc[:, 0] + 0.2)
hair = (lc[:, 2] >= lc[:, 0]) & (lc.max(1) < 0.35)  # (dark and blue; her brows and lashes, dark but brown, stay in)
me.calc_loop_triangles() if hasattr(me, "calc_loop_triangles") else None
nrm = np.empty(len(me.polygons) * 3); me.polygons.foreach_get("normal", nrm); nrm = nrm.reshape(-1, 3)
ls = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_start", ls)
lt = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", lt)
# the region: her face's front, skin, below the mask, inside an oval round her nose
cen = np.array([co[vil[s:s + t]].mean(0) for s, t in zip(ls, lt)])
ex, ez = (cen[:, 0] - FRAME["x"]) / 0.105, (cen[:, 2] - 2.955) / 0.155
mouth = (np.abs(cen[:, 0] - FRAME["x"]) < 0.05) & (np.abs(cen[:, 2] - 2.915) < 0.025) & (cen[:, 1] < -0.1)  # (her lips' folds face any way)
inreg = (ex ** 2 + ez ** 2 < 1) & ((nrm[:, 1] < -0.05) | mouth) & (cen[:, 2] < 3.1)
pskin = np.array([hair[s:s + t].mean() < 0.5 and not glow[s:s + t].any() for s, t in zip(ls, lt)])
reg = inreg & pskin
print("face polygons", int(reg.sum()), flush=True)
# the blend: the repaint inside, the flat render at the rim and round the eyes (in the frame's pixels)
yy, xx = np.mgrid[0:SIZE, 0:SIZE] + 0.5
fx = X0 + xx / SIZE * FRAME["s"]; fz = Z0 + yy / SIZE * FRAME["s"]  # (image rows bottom up, as Blender's pixels)
r = np.sqrt(((fx - FRAME["x"]) / 0.105) ** 2 + ((fz - 2.955) / 0.155) ** 2)
m = np.clip((0.92 - r) / 0.12, 0, 1)
gv = co[np.unique(vil[np.repeat(glow, 1)])] if glow.any() else np.zeros((0, 3))
gv = gv[(np.abs(gv[:, 0] - FRAME["x"]) < 0.12) & (gv[:, 2] > 2.9) & (gv[:, 2] < 3.1) & (gv[:, 1] < -0.1)]
for e in gv[:: max(1, len(gv) // 400)]:
    d = np.hypot(fx - e[0], fz - e[2])
    m = np.minimum(m, np.clip((d - 0.002) / 0.004, 0, 1))
alpha = plat[..., 3:4]
face = net[..., :3] * m[..., None] + plat[..., :3] * (1 - m[..., None])
face = np.where(alpha > 0.5, face, net[..., :3])
img = bpy.data.images.new("athena_visage", SIZE, SIZE)
img.pixels.foreach_set(np.concatenate([face, np.ones((SIZE, SIZE, 1))], 2).astype(np.float32).ravel()); img.pack()
# its material: the body's, its texture swapped
mat = me.materials[0].copy(); mat.name = "visage"
nt = mat.node_tree
tn = nt.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node
tn.image = img
uvf = me.uv_layers.new(name="visage")
for n in nt.nodes:
    if n.type == "TEX_IMAGE": n.interpolation = "Linear"
uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "visage"
nt.links.new(uvn.outputs["UV"], tn.inputs["Vector"])
em = nt.nodes["Principled BSDF"].inputs["Emission Color"]
for l in list(em.links): nt.links.remove(l)  # (no glow inside the region: the eyes are left out of it)
em.default_value = (0, 0, 0, 1); nt.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0
me.materials.append(mat); mi = len(me.materials) - 1
fu = np.stack([(co[vil, 0] - X0) / FRAME["s"], (co[vil, 2] - Z0) / FRAME["s"]], 1)
# (the other polygons keep a copy of their atlas UVs on this layer, unused by their material)
lreg = np.repeat(reg, lt)
uvf.data.foreach_set("uv", np.where(lreg[:, None], fu, uvl).astype(np.float32).ravel())
for i in np.nonzero(reg)[0]: me.polygons[int(i)].material_index = mi
me.update()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=92,
                          export_apply=True, export_attributes=True)
print("face texture applied", SIZE, flush=True)
