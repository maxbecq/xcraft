"""Thor B3 (Meshy t2.5) for the game: tools/meshy/normalize.py's sizing, plus
- the hammer in his right hand as on the board (-x, facing +z: the rig's arm_1, which units.ts hammer swings);
- the red cape repainted pure blue, the colour models.ts teamSkin turns into the team's.
Usage: Blender -b --factory-startup -P thor-norm.py -- in.glb out.glb height [texture_px]"""
import sys, bpy, numpy as np
src, dst, height, *rest = sys.argv[sys.argv.index("--") + 1:]
height = float(height); tex_px = int(rest[0]) if rest else 1024
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vs = o.data.vertices
xs = [v.co.x for v in vs]; ys = [v.co.y for v in vs]; zs = [v.co.z for v in vs]
s = height / (max(zs) - min(zs))
cx, cy, z0 = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, min(zs)
for v in vs:
    v.co.x = (v.co.x - cx) * s
    v.co.y = (v.co.y - cy) * s
    v.co.z = (v.co.z - z0) * s
for img in bpy.data.images:
    if img.size[0] > tex_px: img.scale(tex_px, tex_px)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    # The hull's pale blue edge line, kept pale blue but out of teamSkin's mask (b - max(1.5 r, g) at most 0, in linear colour): it took
    # the team colour (the user, 03/12).
    edge = (b > 0.45) & (b > r + 0.12) & (b >= g)
    px[edge, 0], px[edge, 1] = 0.86 * b[edge], 0.92 * b[edge]  # 1.5 r >= b once linear (0.86^2.2 = 0.72)
    print("edge texels", int(edge.sum()))
    # The hull's dark navy (hammer head and shaft) read as team paint: brought to a neutral dark slate.
    navy = (np.maximum(np.maximum(r, g), b) < 0.4) & (b > r) & (b > g)
    px[navy, 2] = np.maximum(r[navy], g[navy]) * 1.08
    print("navy texels", int(navy.sum()))
    red = (r > 0.12) & (r > 1.7 * g) & (r > 1.7 * b)
    k = r[red] + 0.3 * g[red]
    px[red, 0], px[red, 1], px[red, 2] = 0.12 * k, 0.22 * k, k
    img.pixels = px.ravel().tolist()
    img.pack()
    print("cape texels", int(red.sum()), "of", w * h)
for m in bpy.data.materials: m.name = "meshy"
# The hammer (dark hull head, dark shaft, and the small parts on it) as its own node "marteau": godrig binds it whole
# to arm_1, so the shaft reaching the ground swings with the arm and does not bend at the hips.
img = next(iter(bpy.data.images)); w, h = img.size
pix = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
bpy.ops.object.select_all(action="DESELECT"); o.select_set(True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="LOOSE"); bpy.ops.object.mode_set(mode="OBJECT")
parts = [x for x in bpy.context.scene.objects if x.type == "MESH"]
ham = []
for x in parts:
    uv = x.data.uv_layers.active.data
    cols = [pix[min(h - 1, int(l.uv[1] * h)), min(w - 1, int(l.uv[0] * w)), :3] for l in uv]
    lum = float(np.mean([c.mean() for c in cols])) if cols else 1
    xs = [v.co.x for v in x.data.vertices]; ys = [v.co.y for v in x.data.vertices]; zs = [v.co.z for v in x.data.vertices]
    cx = sum(xs) / len(xs)
    print(f"part {x.name} n={len(xs)} lum={lum:.2f} x={min(xs):.2f}..{max(xs):.2f} y={min(ys):.2f}..{max(ys):.2f} z={min(zs):.2f}..{max(zs):.2f}")
    cy = sum(ys) / len(ys)
    # Dark and on the hammer's side, not behind (the cape, repainted blue, is dark too but hangs at y > 0.2); or a thin
    # tall part there (the shaft's gold band).
    if cx < -0.45 and ((cy < 0.25 and lum < 0.36) or (max(xs) - min(xs) < 0.35 and max(zs) - min(zs) > 2)):
        ham.append(x); print("  -> hammer", x.name)
bpy.ops.object.select_all(action="DESELECT")
body = [x for x in parts if x not in ham]
for x in body: x.select_set(True)
bpy.context.view_layer.objects.active = body[0]; bpy.ops.object.join(); body[0].name = "corps"
if ham:
    bpy.ops.object.select_all(action="DESELECT")
    for x in ham: x.select_set(True)
    bpy.context.view_layer.objects.active = ham[0]; bpy.ops.object.join(); ham[0].name = "marteau"
print("hammer parts", len(ham))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True)
print(f"normalised -> {dst}: {len(o.data.polygons)} faces, scale {s:.4f}")
