"""The new Thor of 10/12 (the user: « générer une alternative à partir des planches 2D », with the energy cape): Meshy
t2.5 smart topology (some 20 500 faces) and meshy-n1 2K texture from the face view of the painted board v2 (no cape,
no lightning: the cape and the hammer's lightning are effects in the game; xcraft-revues/dieux/thor/nouveau-2d).
Made ready for the game as thor0812.py made the 08/12 one, with less to mend (smart topology comes clean, in parts):
- Meshy's split vertices welded, fitted to 4.18 high with the feet on the ground, the torso on x = 0 and y = 0;
- the hammer (its shaft and its head, loose parts of their own) taken out as the node "marteau", bound whole to arm 1;
- a painted, matte finish (the user, 10/12: « matière simple, peu spéculaire, sans métal ni reflets calculés »):
  no metal, roughness 1, no normal map; the only light of its own the robe's gold runes, an emissive map of their
  glyphs alone (small gold strokes set in the white cloth, not the long gold trims);
- the robe and its gold marked `_robe` (1), kept off the arms; the arms' skin `_arm` (1), whole on them; the gold
  cuffs `_fore` (1), whole on the forearm (godrig.ts procRig).
Prints the fist, elbows and hand in the game's frame (x, height, front), for godrig's RIGS.thor.
Usage: Blender -b --factory-startup -P thornouveau.py -- in.glb out.glb"""
import sys, bpy, bmesh, numpy as np
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
TOP = 4.18
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
# The torso (the chest between the arms) on x = 0 and y = 0: the hammer held out in front skews the box.
chest = co[(co[:, 2] > 2.3) & (co[:, 2] < 2.9) & (np.abs(co[:, 0] - co[:, 0].mean()) < 0.3)]
co -= [(co[:, 0].min() + co[:, 0].max()) / 2, chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()

# Loose parts: the hammer's shaft (from the ground, all on the right hand's side, -x) and its head (above the fist).
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
part = -np.ones(len(bm.verts), dtype=np.int64); k = 0
for v in bm.verts:
    if part[v.index] >= 0: continue
    stack = [v]; part[v.index] = k
    while stack:
        x = stack.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if part[y.index] < 0: part[y.index] = k; stack.append(y)
    k += 1
hammer = set()
for p in range(k):
    P = co[part == p]
    if P[:, 0].max() < -0.5 and (P[:, 2].min() < 0.1 or P[:, 2].min() > 3.1): hammer.add(p)
print("parts", k, "hammer parts", [(int((part == p).sum()), co[part == p].min(0).round(2).tolist(), co[part == p].max(0).round(2).tolist()) for p in hammer], flush=True)
for f in bm.faces: f.select_set(False)
for e in bm.edges: e.select_set(False)
for v in bm.verts: v.select_set(part[v.index] in hammer)
bm.select_flush(True); bm.to_mesh(me); bm.free()
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
hm = next(x for x in bpy.context.scene.objects if x.type == "MESH" and x is not o)
hm.name = "marteau"; o.name = "corps"
H = np.array([v.co[:] for v in hm.data.vertices])
shaft = H[H[:, 2] < 3.1]
# its axis from the middle of its foot to the middle of its top (a fit over its vertices leant to its rings' dense ends)
foot, neck = shaft[shaft[:, 2] < 0.6].mean(0), shaft[shaft[:, 2] > 2.6].mean(0)
axis = (neck - foot) / np.linalg.norm(neck - foot)
head = H[H[:, 2] > 3.15]
print("shaft axis (game frame)", np.round([axis[0], axis[2], -axis[1]], 3).tolist(), "head along it", round(float((head @ axis).max() - (head @ axis).min()), 3), flush=True)

# The painted matte finish, the runes' emissive map.
mat = o.data.materials[0]
mat.name = "meshy"
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
r, g, b = px[..., 0], px[..., 1], px[..., 2]
gold = (r > 0.55) & (g > 0.35) & (b < 0.45) & (r - b > 0.3)
white = (px[..., :3].min(-1) > 0.62) & (px[..., :3].max(-1) - px[..., :3].min(-1) < 0.15)
def box(m, rad):  # share of the square of side 2 rad + 1 round each texel where m holds
    c = np.pad(m.astype(np.float32), rad + 1).cumsum(0).cumsum(1)
    n = 2 * rad + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n])[:h, :w] / n / n
cand = gold & (box(white, 6) > 0.35)
# Its gold strokes, each a small patch of its own: labels spread over neighbours (a few dozen passes reach across any
# glyph; a long trim keeps labels spread over long runs), then each label's extent and area.
big = h * w
lab = np.where(cand, np.arange(big).reshape(h, w), big)
for _ in range(70):
    m = lab.copy()
    m[1:] = np.minimum(m[1:], lab[:-1]); m[:-1] = np.minimum(m[:-1], lab[1:])
    m[:, 1:] = np.minimum(m[:, 1:], lab[:, :-1]); m[:, :-1] = np.minimum(m[:, :-1], lab[:, 1:])
    m = np.where(cand, m, big)
    if (m == lab).all(): break
    lab = m
ys, xs = np.nonzero(cand)
u, inv = np.unique(lab[ys, xs], return_inverse=True)
lox = np.full(len(u), 1e9); hix = np.full(len(u), -1e9); loy = lox.copy(); hiy = hix.copy()
np.minimum.at(lox, inv, xs); np.maximum.at(hix, inv, xs); np.minimum.at(loy, inv, ys); np.maximum.at(hiy, inv, ys)
area = np.bincount(inv)
glyph = (np.maximum(hix - lox, hiy - loy) < 44 * w / 2048) & (area > 6) & (area < 900 * (w / 2048) ** 2)
rune = np.zeros((h, w), dtype=bool); rune[ys, xs] = glyph[inv]
rune = box(rune, 1) > 0  # a texel wider, so the stroke's soft edge glows too
print("rune glyphs", int(glyph.sum()), "texels", int(rune.sum()), flush=True)
em = np.zeros_like(px); em[..., 3] = 1
em[rune, :3] = px[rune, :3]
ei = bpy.data.images.new("thor_runes", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
tn.interpolation = "Linear"
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0

# The body's marks (godrig.ts procRig): the arms' skin, the robe and its gold, the cuffs.
me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lv)
lc = px[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1), :3]
def per_vertex(mask):
    out = np.zeros(len(V), dtype=bool); out[lv[mask]] = True; return out
# skin and gold are both warm; the gold has next to no blue, the skin keeps some
skin = per_vertex((lc[:, 0] > lc[:, 2] + 0.25) & (lc[:, 2] >= 0.18) & (lc[:, 2] < 0.6) & (lc[:, 1] > lc[:, 2]))
vgold = per_vertex((lc[:, 0] > 0.55) & (lc[:, 1] > 0.3) & (lc[:, 2] < 0.18))
limb = (np.abs(V[:, 0]) > 0.45) & (V[:, 2] > 1.6) & (V[:, 2] < 3.1)
arm = (skin & limb).astype(np.float32)
fore = (vgold & limb & (V[:, 2] < 2.75) & ~skin).astype(np.float32)  # the cuffs, from the elbow down
robe = (~skin & (fore == 0) & (V[:, 2] > 0.4) & (V[:, 2] < 3.05)).astype(np.float32)
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe)
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", arm)
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore)
print("robe", int(robe.sum()), "arm skin", int(arm.sum()), "cuffs", int(fore.sum()), "of", len(V), flush=True)
def at(sel): P = V[sel]; return np.round([P[:, 0].mean(), P[:, 2].mean(), -P[:, 1].mean()], 2).tolist()
print("fist", at(skin & (V[:, 0] < -0.75) & (V[:, 1] < -0.3)), "free hand", at(skin & (V[:, 0] > 0.85) & (V[:, 2] < 2.0)),
      "right cuff", at((fore > 0) & (V[:, 0] < 0)), "left cuff", at((fore > 0) & (V[:, 0] > 0)), flush=True)
print("body faces", len(me.polygons), "hammer faces", len(hm.data.polygons), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
