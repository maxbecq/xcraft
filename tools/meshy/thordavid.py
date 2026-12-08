"""Thor at the David canon, option B (05/12): Meshy 7.1 multi-image from the four views of the validated board
(xcraft-revues/dieux/canon-david/thor/chatgpt-fiche-david: face, 3/4, profile v2, back), Ultra geometry, meshy-7 4K
texture, remeshed to 30 000 faces (thor-david-e2.glb: its helmet a round dome as the board's, where the first try's
was a tall cone).
Made ready for the game as the B3 Thor was (thor-norm.py, thor-capemask.py), in one pass:
- 4.1 high as before, centred, feet on the ground, facing +z (glTF);
- the base colour alone, 4096 px as Apollon's; the red cape repainted pure blue (models.ts teamSkin makes it the team's),
  the hammer's blue edge a dark steel blue kept out of the team mask, its dark steel brought to a neutral slate;
  skin and robe a warmer peach;
- the helmet's T-shaped visor (painted a dark gold by Meshy) painted black, as on the board;
- the hammer (head, gold ring, shaft) as its own node "marteau", which godrig binds whole to arm 1: Meshy's remesh
  leaves it in loose parts of its own, picked by where they lie (round the shaft's axis, or the head's block);
- the cape marked `_cape` (1 on its texels) for the rig: none of it goes with the arms.
The result goes to public/models as it is, NOT through tools/meshy/compress.sh (quantized positions break the rig).
Usage: Blender -b --factory-startup -P thordavid.py -- in.glb out.glb"""
import sys, bpy, bmesh, numpy as np
from mathutils import Matrix, Vector
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
HEIGHT, TEX = 4.1, 4096
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
co = np.array([v.co[:] for v in o.data.vertices])
lo, hi = co.min(0), co.max(0)
s = HEIGHT / (hi[2] - lo[2])
co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * s
o.data.vertices.foreach_set("co", co.ravel())
o.data.update()

# Base colour only, the PBR maps dropped (as Apollon's): the game draws it with its own light.
mat = o.data.materials[0]
nodes = mat.node_tree.nodes
bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
img = bsdf.inputs["Base Color"].links[0].from_node.image
for name in ("Metallic", "Roughness", "Normal"):
    for l in list(bsdf.inputs[name].links): mat.node_tree.links.remove(l)
bsdf.inputs["Metallic"].default_value, bsdf.inputs["Roughness"].default_value = 0.0, 0.8
for i in list(bpy.data.images):
    if i != img: bpy.data.images.remove(i)
if img.size[0] != TEX: img.scale(TEX, TEX)
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
r, g, b = px[:, 0], px[:, 1], px[:, 2]
edge = (b > 0.45) & (b > r + 0.12) & (b >= g)  # the hammer's pale blue edge: pale blue, but no team paint
px[edge, 0], px[edge, 1], px[edge, 2] = 0.47 * b[edge], 0.51 * b[edge], 0.55 * b[edge]
navy = (np.maximum(np.maximum(r, g), b) < 0.4) & (b > r) & (b > g)  # dark steel read as team paint: a neutral slate
m = (r[navy] + g[navy] + b[navy]) / 3
px[navy, 0], px[navy, 1], px[navy, 2] = m, m, m * 1.04
# Skin and robe a warmer peach (the board's), as the game's light whitens them: the pale warm texels, not the gold.
warm = (r > 0.6) & (b > 0.4) & (r >= g) & (g >= b) & (r - b < 0.45)
px[warm, 0] *= 0.97; px[warm, 1] *= 0.86; px[warm, 2] *= 0.72
red = (r > 0.12) & (r > 1.7 * g) & (r > 1.7 * b)
k = r[red] + 0.3 * g[red]
px[red, 0], px[red, 1], px[red, 2] = 0.12 * k, 0.22 * k, k
# The visor: the front faces of the helmet whose texels are a darker gold than its shell, painted black.
me = o.data
uv = me.uv_layers.active.data
pix = px.reshape(h, w, 4)
hx = float(np.median([v.co.x for v in me.vertices if v.co.z > 3.5 and v.co.x > -0.5]))
visor = 0
for poly in me.polygons:
    c = poly.center
    if not (abs(c.x - hx) < 0.2 and 3.3 < c.z < 3.85 and c.y < 0 and poly.normal.y < -0.2): continue
    T = np.array([uv[li].uv[:] for li in poly.loop_indices]) * [w, h]
    (x0, y0), (x1, y1) = np.floor(T.min(0)).astype(int).clip(0), np.ceil(T.max(0)).astype(int)
    patch = pix[y0:y1 + 1, x0:x1 + 1, :3].reshape(-1, 3)
    if not len(patch): continue
    m = patch.mean(0)
    if not (m.max() < 0.82 and m[0] > m[2] + 0.2): continue
    visor += 1
    ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
    for k in range(1, len(T) - 1):  # the face's UV triangles, a little grown so no gold seam is left between them
        a, b_, c_ = T[0], T[k], T[k + 1]
        d = (b_[1] - c_[1]) * (a[0] - c_[0]) + (c_[0] - b_[0]) * (a[1] - c_[1])
        if abs(d) < 1e-9: continue
        l1 = ((b_[1] - c_[1]) * (xs + 0.5 - c_[0]) + (c_[0] - b_[0]) * (ys + 0.5 - c_[1])) / d
        l2 = ((c_[1] - a[1]) * (xs + 0.5 - c_[0]) + (a[0] - c_[0]) * (ys + 0.5 - c_[1])) / d
        inside = (l1 >= -0.05) & (l2 >= -0.05) & (1 - l1 - l2 >= -0.05)
        pix[ys[inside], xs[inside], :3] = 0.03
print("visor faces", visor)
img.pixels = px.ravel().tolist()
img.pack()
print("warm", int(warm.sum()), "edge", int(edge.sum()), "navy", int(navy.sum()), "cape texels", int(red.sum()), "of", w * h)
mat.name = "meshy"

# The cape, for the rig: its vertices on blue texels.
pix = px.reshape(h, w, 4)
me = o.data
uv = me.uv_layers.active.data
cape = np.zeros(len(me.vertices), dtype=np.float32)
for poly in me.polygons:
    for li in poly.loop_indices:
        u, v = uv[li].uv
        rr, gg, bb = pix[min(h - 1, max(0, int(v * h))), min(w - 1, max(0, int(u * w))), :3]
        if bb > rr + 0.15 and bb > gg + 0.1: cape[me.loops[li].vertex_index] = 1
me.attributes.new("_cape", "FLOAT", "POINT").data.foreach_set("value", cape)
print("cape vertices", int(cape.sum()), "of", len(me.vertices))
# Centred front to back on his feet (not the cape's and hammer's box): the rig's legs and arms are set about z = 0.
feet = [v.co for v in me.vertices if v.co.z < 0.12 and abs(v.co.x) < 0.75 and cape[v.index] < 0.5]
dy = (min(p.y for p in feet) + max(p.y for p in feet)) / 2

# The hammer: Blender frame (z up, front -y), in his right hand (-x). Its shaft (tilted out and forward, read off the
# normalised model: (-0.60, 0.25) at the ground, (-0.93, -0.35) under the ring at 3.0), its gold ring at 3.0-3.15 and
# the head's block above 3.15. Face by
# face (Meshy's loose parts mix the shaft with the fingers round it): the dark ones round the shaft's axis, and all
# within the head's block, are the hammer; the fist's pale fingers stay with the body.
def shaft_x(z): return -0.60 - 0.11 * z
def shaft_y(z): return 0.25 - 0.20 * z
def off(p): return Vector((p.x - shaft_x(p.z), p.y - shaft_y(p.z))).length
HEAD_Z, HEAD_X, HEAD_Y = 3.15, (-1.5, -0.62), (-1.0, 0.06)
uv = me.uv_layers.active.data
sel, drop, dark_uv = [], [], None
for poly in me.polygons:
    u = sum((uv[li].uv for li in poly.loop_indices), Vector((0, 0))) / poly.loop_total
    rgb = pix[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
    lum = rgb.mean()
    ivory = lum > 0.55 and rgb[0] >= rgb[2] and rgb.max() - rgb.min() < 0.2  # skin, tunic (not the gold, nor the pale blue edge)
    ps = [me.vertices[i].co for i in poly.vertices]
    on_shaft = all(off(p) < (0.24 if p.z > 0.3 else 0.1) for p in ps) and lum < 0.3
    in_head = all(p.z > HEAD_Z and HEAD_X[0] < p.x < HEAD_X[1] and HEAD_Y[0] < p.y < HEAD_Y[1] for p in ps) and not ivory
    ring = all(off(p) < 0.2 and 2.9 < p.z < 3.25 for p in ps) and not ivory
    sel.append(bool(on_shaft or in_head or ring))
    # What is left of the shaft's foot in the body (pale faces by the boot): dropped, or it stays on the ground.
    drop.append(not sel[-1] and all(off(p) < 0.1 and p.z < 0.35 for p in ps))
    if on_shaft and dark_uv is None and 0.5 < ps[0].z < 1.5: dark_uv = u.copy()
print("hammer faces", sum(sel))
# Two copies, each with the other's faces deleted (then their loose vertices).
o.name = o.data.name = "corps"
hm = o.copy(); hm.data = o.data.copy(); bpy.context.scene.collection.objects.link(hm)
hm.name = hm.data.name = "marteau"
for ob, keep in ((o, False), (hm, True)):
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if sel[f.index] != keep or drop[f.index]], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(ob.data); bm.free()
body, ham = [o], [hm]
print("dropped", sum(drop))
# The shaft inside the fist (its faces were painted as the fingers and stay with the body): a plain dark cylinder there,
# so the shaft is whole once the hammer turns in his fist.
bm = bmesh.new(); bm.from_mesh(hm.data)
# From the shaft's own middle just below and above the fist (the axis above is only a guess, a little off).
def middle(lo, hi):
    ps = [v.co for v in bm.verts if lo < v.co.z < hi and off(v.co) < 0.15]
    return sum(ps, Vector()) / len(ps)
bm.verts.ensure_lookup_table()
a, b = middle(1.75, 1.95), middle(2.5, 2.7)
R = 0.055
made = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=R, radius2=R, depth=(b - a).length,
                             matrix=Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
uvl = bm.loops.layers.uv.active
new = {v for v in made["verts"]}
for f in bm.faces:
    if all(v in new for v in f.verts):
        for l in f.loops: l[uvl].uv = dark_uv
bm.to_mesh(hm.data); bm.free()
hv = [v.co for v in ham[0].data.vertices]
print("hammer verts", len(hv), "z %.2f..%.2f" % (min(p.z for p in hv), max(p.z for p in hv)))
for x in (body[0], ham[0]):
    for v in x.data.vertices: v.co.y -= dy
print("feet centred: glTF z moved by %.3f" % dy)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print(f"-> {dst}: scale {s:.4f}")
