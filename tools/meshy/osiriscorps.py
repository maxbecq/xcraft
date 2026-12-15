"""Osiris C (board xcraft-revues/dieux/dieux-restants-0812/osiris/osiris-C-*.png, kept 08/12), méthode Thor: Meshy t2.5
smart topology and meshy-n1 2K texture from the A-pose face view (xcraft-revues/dieux/osiris/methode-thor/face.png),
made ready like thorarmure.py:
- welded, fitted to 3.29 high with the feet on the ground, the chest on x = 0 and y = 0;
- matte, painted: no metal, roughness 1, no normal map;
- the sash and the front panel blue, not the board's red (the user, 15/12: « L'écharpe et le pan doivent être bleus »):
  every red texel turned to the blue of his old sash, its shading kept;
- the panel Meshy put behind him (red, gold edged, not on the board) taken off: its faces behind the legs below the belt;
- his eyes and cyan lines lit, their own light only;
- the crook (right hand), the flail (left hand) and the djed bars (behind his head) from
  tools/blender/dieux/osiris_accessoires.py, nodes "crosse", "fleau", "djed".
Usage: Blender -b --factory-startup -P osiriscorps.py -- in.glb accessoires.glb out.glb"""
import sys, bpy, bmesh, colorsys, numpy as np
from mathutils import Vector, Matrix
src, acc, dst = sys.argv[sys.argv.index("--") + 1:][:3]
TOP = 3.29
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None; o.name = "corps"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
chest = co[(co[:, 2] > 2.0) & (co[:, 2] < 2.3) & (np.abs(co[:, 0]) < 0.3)]
co -= [(co[:, 0].min() + co[:, 0].max()) / 2, chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()

# The texture: matte; red to blue; the cyan lit.
mat = me.materials[0]; mat.name = "meshy"
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
tnode = bsdf.inputs["Base Color"].links[0].from_node
img = tnode.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
r, g, b = px[..., 0], px[..., 1], px[..., 2]
mx, mn = px[..., :3].max(-1), px[..., :3].min(-1)
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
red = (r == mx) & (sat > 0.25) & (r > 0.1) & (g < r * 0.6) & (b < r * 0.7)
BLUE = np.array(colorsys.hsv_to_rgb(0.62, 1.0, 1.0), dtype=np.float32)
# keep each texel's brightness and saturation, hue to blue: v * (1 - s + s * hue colour)
v = mx[red] * 0.92; s = sat[red]
px[red, :3] = v[:, None] * ((1 - s)[:, None] + s[:, None] * BLUE[None])
cyan = (g > 0.55) & (b > 0.55) & (r < 0.45) & (np.minimum(g, b) - r > 0.3)
print("red texels", int(red.sum()), "cyan texels", int(cyan.sum()), flush=True)
em = np.zeros_like(px); em[..., 3] = 1
em[cyan, :3] = px[cyan, :3]
ei = bpy.data.images.new("osiris_lumiere", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei; tn.interpolation = "Linear"
uvn = tnode.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0

# The back panel (Meshy's, not on the board): the flap between his legs is one thin piece, its front the gold tab
# under the front panel, its back the invented panel; so it is not cut but repainted: over the skirt in the skirt's
# white, below the skirt's hem in the tab's gold (from behind, the tab's back between his legs), each texel keeping
# its own light and dark. (Cut, it opened the tab: they are one piece.)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
BELT, HEM, KNEE = 1.65, 1.2, 0.6
mx, mn = px[..., :3].max(-1), px[..., :3].min(-1)  # again, after the blue
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
lum = px[..., :3].mean(-1)
white = (sat < 0.15) & (lum > 0.6)
gold_t = (r > 0.5) & (g > 0.35) & (b < 0.35) & (r > b + 0.3)
blue_t = (b == mx) & (sat > 0.35)
def raster(tri):
    """texel mask of a UV triangle"""
    P = tri * [w, h]; x0, y0 = np.floor(P.min(0)).astype(int); x1, y1 = np.ceil(P.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = P
    d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(d) < 1e-9: return None
    l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d; l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
    m = (l1 >= -0.02) & (l2 >= -0.02) & (1 - l1 - l2 >= -0.02)
    return y0, x0, m
over = np.zeros((h, w), bool); under = np.zeros((h, w), bool); nf = 0
for poly in me.polygons:
    c = poly.center
    if not (KNEE < c.z < BELT and c.y > 0.02 and abs(c.x) < 0.25 and poly.normal.y > -0.3): continue
    ls = list(poly.loop_indices); nf += 1
    for k in range(1, len(ls) - 1):
        q = raster(uv[[ls[0], ls[k], ls[k + 1]]])
        if q is None: continue
        y0, x0, m = q; ys, xs = np.nonzero(m); ys += y0; xs += x0
        ok = (ys >= 0) & (ys < h) & (xs >= 0) & (xs < w); ys, xs = ys[ok], xs[ok]
        (over if c.z > HEM else under)[ys, xs] = True
over &= blue_t | gold_t; under &= blue_t | gold_t
def repaint(mask, ref):
    if not mask.any(): return
    col = np.median(px[ref, :3], 0)
    l = lum[mask]; t = l / max(np.median(l), 1e-3)
    px[mask, :3] = np.clip(col[None] * (0.85 + 0.15 * t)[:, None], 0, 1)
repaint(over, white); repaint(under, gold_t)
print("back panel faces", nf, "texels over the skirt", int(over.sum()), "below", int(under.sum()), flush=True)
img.pixels.foreach_set(px.ravel()); img.pack()

# Props: the accessory meshes (each at its origin, in game units), placed for the stills: crook in his right fist (-x),
# flail in his left (+x), held upright; the djed behind his head. In game godrig binds them to the hands.
bpy.ops.import_scene.gltf(filepath=acc)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
def hand(sx):
    arm = V[(sx * V[:, 0] > 0.5) & (V[:, 2] > 0.8)]
    tip = arm[arm[:, 2] < arm[:, 2].min() + 0.12]
    return Vector(tip.mean(0))
head = V[V[:, 2] > 2.75]
neck_back = float(V[(V[:, 2] > 2.55) & (V[:, 2] < 2.95) & (np.abs(V[:, 0]) < 0.25)][:, 1].max())
for name, at in (("crosse", hand(-1) + Vector((0, 0, -0.45))), ("fleau", hand(1) + Vector((0, 0, -0.45))),
                 ("djed", Vector((0, neck_back + 0.02, 2.45)))):
    p = bpy.data.objects[name]; p.location = at
    print(name, "at", [round(x, 3) for x in at], flush=True)
print("hands", [round(x, 3) for x in hand(-1)], [round(x, 3) for x in hand(1)], flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
