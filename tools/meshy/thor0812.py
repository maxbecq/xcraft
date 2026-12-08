"""Thor of 08/12: Meshy 7.1 multi-image from four views redrawn on the validated v3 (xcraft-revues/dieux/thor/meshy-2d-0812:
face, 3/4, profile, back; meshy-7 4K texture with PBR), its decorations (helmet, collar, belt, cuffs, carved shaft) in
the mesh and texture at once. Made ready for the game as thordavid.py made the 05/12 one:
- decimated to 40 000 faces (Meshy gives 1.5 M), fitted to the v3's box (4.18 high, feet on the ground) so the rig's
  grip, hands and elbows (godrig.ts RIGS.thor) still fall where they were;
- base colour 4096 px, metallic and roughness kept (Thor is OWN_METAL: his gold is metal by its own map), normal map
  dropped; the hammer's dark steel brought to a neutral slate and its pale edge greyed, out of the team mask;
- the cape marked `_cape` (1 on its blue texels) for the rig;
- the hammer (head, gold ring, shaft) as its own node "marteau", bound whole to arm 1: the shaft's axis fitted to its
  dark wood, its faces near that axis (not the fist's skin) and the head's block above it; a plain cylinder in the
  shaft's wood through the fist, so the shaft is whole when it slides in the hand.
Usage: Blender -b --factory-startup -P thor0812.py -- in.glb out.glb"""
import sys, bpy, bmesh, numpy as np
from mathutils import Matrix, Vector
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
FACES, TOP, CX, CY = 40000, 4.18, 0.0, 0.065
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
m = o.modifiers.new("d", "DECIMATE"); m.ratio = FACES / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier="d")
co = np.array([v.co[:] for v in o.data.vertices]); lo, hi = co.min(0), co.max(0)
co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * (TOP / (hi[2] - lo[2])) + [CX, CY, 0]
o.data.vertices.foreach_set("co", co.ravel()); o.data.update()

mat = o.data.materials[0]
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
for l in list(bsdf.inputs["Normal"].links): mat.node_tree.links.remove(l)
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
r, g, b = px[:, 0], px[:, 1], px[:, 2]
edge = (b > 0.45) & (b > r + 0.12) & (b >= g) & (b < r + 0.3)  # a pale blue edge, not the cape's deep blue
px[edge, 0], px[edge, 1], px[edge, 2] = 0.47 * b[edge], 0.51 * b[edge], 0.55 * b[edge]
navy = (np.maximum(np.maximum(r, g), b) < 0.3) & (b > r) & (b > g) & (b - r < 0.12)  # dark steel, not the cape
k = (r[navy] + g[navy] + b[navy]) / 3
px[navy, 0], px[navy, 1], px[navy, 2] = k, k, k * 1.04
img.pixels = px.ravel().tolist(); img.pack()
print("edge", int(edge.sum()), "navy", int(navy.sum()))
mat.name = "meshy"
pix = px.reshape(h, w, 4)
me = o.data
uv = me.uv_layers.active.data
def texel(u): return pix[min(h - 1, max(0, int(u[1] * h))), min(w - 1, max(0, int(u[0] * w))), :3]

cape = np.zeros(len(me.vertices), dtype=np.float32)
for poly in me.polygons:
    for li in poly.loop_indices:
        rr, gg, bb = texel(uv[li].uv)
        if bb > rr + 0.15 and bb > gg + 0.1: cape[me.loops[li].vertex_index] = 1
me.attributes.new("_cape", "FLOAT", "POINT").data.foreach_set("value", cape)
print("cape vertices", int(cape.sum()), "of", len(me.vertices))

# Faces by colour, at their centre's texel.
cen, col = [], []
for poly in me.polygons:
    u = sum((uv[li].uv for li in poly.loop_indices), Vector((0, 0))) / poly.loop_total
    cen.append(poly.center.copy()); col.append(texel(u))
cen, col = np.array([c[:] for c in cen]), np.array(col)
lum = col.mean(1)
skin = (col[:, 0] > 0.8) & (col[:, 1] > 0.55) & (col[:, 1] < 0.78) & (col[:, 2] > 0.33) & (col[:, 2] < 0.55)
wood = (col[:, 0] > col[:, 2] + 0.05) & (col[:, 0] < 0.7) & (lum < 0.5) & (lum > 0.06) & (cen[:, 0] < -0.4)
# The shaft's axis: its wood's principal direction, refitted on the wood near it (not the boots' or belt's browns).
P = cen[wood]
for it in range(4):
    c0 = P.mean(0); d = np.linalg.svd(P - c0)[2][0]
    if d[2] < 0: d = -d
    tt = (cen - c0) @ d; dd = np.linalg.norm((cen - c0) - np.outer(tt, d), axis=1)
    P = cen[wood & (dd < (0.3, 0.2, 0.14, 0.12)[it])]
t = (cen - c0) @ d
dist = np.linalg.norm((cen - c0) - np.outer(t, d), axis=1)
# Round the fist (and the cuff above it) only the wood is the hammer: the fingers and the gold stay with him.
# Elsewhere everything near the axis is, its carving's pale texels and the gold ring under the head included.
blue = (col[:, 2] > col[:, 0] + 0.1)
by_fist = ((cen[:, 2] > 1.5) & (cen[:, 2] < 2.75)) | (cen[:, 2] < 0.35)  # and by the boot
white = (lum > 0.8) & (col.max(1) - col.min(1) < 0.08)
near = ~blue & ~skin & ~white & np.where(by_fist, wood & (dist < 0.14), dist < 0.21)
tw = t[wood & (dist < 0.13)]
t_top = np.percentile(tw, 99.5)
head = (t > t_top - 0.05) & (dist < 0.75) & ~skin & ~blue & (cen[:, 0] < -0.25)
sel = near | head
print("axis", c0.round(3), d.round(3), "wood top t", round(float(t_top), 2), "hammer faces", int(sel.sum()), "of", len(sel))
fist = skin & (dist < 0.2) & (cen[:, 2] > 1.5) & (cen[:, 2] < 2.8)
fc = cen[fist]
print("fist centre", fc.mean(0).round(2) if len(fc) else None, "z", fc[:, 2].min().round(2) if len(fc) else None, fc[:, 2].max().round(2) if len(fc) else None)
dark_uv = Vector(uv[me.polygons[int(np.where(wood & (dist < 0.08))[0][0])].loop_indices[0]].uv)

o.name = o.data.name = "corps"
hm = o.copy(); hm.data = o.data.copy(); bpy.context.scene.collection.objects.link(hm)
hm.name = hm.data.name = "marteau"
for ob, keep in ((o, False), (hm, True)):
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if bool(sel[f.index]) != keep], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(ob.data); bm.free()
# Through the fist: a plain cylinder in the shaft's wood, from below the fist to above it.
if len(fc):
    ta, tb = ((fc - c0) @ d).min() - 0.05, ((fc - c0) @ d).max() + 0.05
    a, b_ = Vector(c0 + ta * d), Vector(c0 + tb * d)
    bm = bmesh.new(); bm.from_mesh(hm.data)
    made = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.05, radius2=0.05, depth=(b_ - a).length,
                                 matrix=Matrix.Translation((a + b_) / 2) @ (b_ - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
    uvl = bm.loops.layers.uv.active; new = set(made["verts"])
    for f in bm.faces:
        if all(v in new for v in f.verts):
            for l in f.loops: l[uvl].uv = dark_uv
    bm.to_mesh(hm.data); bm.free()
hv = np.array([v.co[:] for v in hm.data.vertices])
print("hammer verts", len(hv), "box", hv.min(0).round(2), hv.max(0).round(2), "body verts", len(o.data.vertices))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst)
