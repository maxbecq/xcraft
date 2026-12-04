"""Seth (fiche v5, Meshy t2.5): his texture worked in detail, free and local (the user, 04/12).
The Meshy atlas is cut in many small islands, so every detail is made in 3D (object space) and baked into the atlas
with Cycles: no seam where an island ends. Baked: ambient occlusion, worn edges (Bevel normal against the true
normal), hammered facets (Voronoi), fine scratches, linen weave and fur streaks. Each is laid on its own stuff,
told apart by the texture's colour:
- the gold armour: hammered, its edges worn bright, grime in its hollows, fine scratches;
- the white kilt: its folds shaded, a linen weave;
- the night-blue skin and jackal head: short fur streaks, shading, a cool light on its ridges;
- the team cloth: its folds shaded only, and kept inside models.ts teamSkin's blue mask;
- borders: a dark inlay line round every gold part and a bright bevel just inside it.
No texel leaves or enters the team mask (b - max(1.5 r, g) > 0.02, tools/meshy/teamred.py).
Usage: Blender -b --factory-startup -P tools/meshy/sethtex.py -- in.glb out.glb
The whole chain, from Meshy's model (xcraft-revues/dieux/seth/seth-meshy-brut.glb):
  AXIS=1.6,2.4 blender ... normalize.py -- brut.glb n.glb 3.23 2048; teamred.py n.glb t.glb; sethprep.py t.glb s.glb;
  sethtex.py s.glb public/models/seth-meshy.glb; SIZE=2048 bash tools/meshy/compress.sh public/models/seth-meshy.glb
"""
import sys

import bpy
import numpy as np
from bpy_extras.mesh_utils import mesh_linked_uv_islands

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
objs = [o for o in sc.objects if o.type == "MESH"]
skin = objs[0].data.materials[0]
img = next(n.image for n in skin.node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = 24
sc.render.bake.margin = 0  # the coverage bake tells the islands from the gutters


def bake(build):
    """Bakes the emission of the node graph build(nodes, links) -> socket, for every part, into a float image."""
    out = bpy.data.images.new("bake", W, H, float_buffer=True, alpha=False)
    out.colorspace_settings.name = "Non-Color"
    m = bpy.data.materials.new("bk")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(build(nt.nodes, nt.links), em.inputs["Color"])
    mo = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], mo.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = out
    nt.nodes.active = tex
    for o in objs:
        o.data.materials[0] = m
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="EMIT")
    a = np.array(out.pixels[:], dtype=np.float32).reshape(H, W, 4)[..., :3].copy()
    for o in objs:
        o.data.materials[0] = skin
    return a


def obj(n, s):
    """Object coordinates scaled per axis (Blender frame, z up)."""
    tc = n.new("ShaderNodeTexCoord")
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = s
    n.id_data.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    return mp.outputs[0]


def details(n, l):
    # R: hammered facets (distance to a Voronoi cell's edge); G: fine scratches (thin streaks of a stretched noise,
    # two directions); B: fur streaks (along the head and limbs, z).
    vo = n.new("ShaderNodeTexVoronoi")
    vo.feature = "DISTANCE_TO_EDGE"
    vo.inputs["Scale"].default_value = 38
    l.new(obj(n, (1, 1, 1)), vo.inputs["Vector"])
    sc1, sc2 = n.new("ShaderNodeTexNoise"), n.new("ShaderNodeTexNoise")
    for s, k in ((sc1, (260, 260, 18)), (sc2, (18, 260, 260))):
        s.inputs["Scale"].default_value = 1
        s.inputs["Detail"].default_value = 2
        l.new(obj(n, k), s.inputs["Vector"])
    mx = n.new("ShaderNodeMath")
    mx.operation = "MAXIMUM"
    l.new(sc1.outputs["Fac"], mx.inputs[0])
    l.new(sc2.outputs["Fac"], mx.inputs[1])
    fur = n.new("ShaderNodeTexNoise")
    fur.inputs["Scale"].default_value = 1
    fur.inputs["Detail"].default_value = 4
    l.new(obj(n, (140, 140, 14)), fur.inputs["Vector"])
    cmb = n.new("ShaderNodeCombineColor")
    l.new(vo.outputs["Distance"], cmb.inputs[0])
    l.new(mx.outputs[0], cmb.inputs[1])
    l.new(fur.outputs["Fac"], cmb.inputs[2])
    return cmb.outputs[0]


# Each UV island numbered (a face attribute), so the borders below stay inside one island: two islands side by side
# in the atlas are far apart on the body.
k = 0
for o in objs:
    a = o.data.attributes.new("isl", "FLOAT", "FACE")
    for isl in mesh_linked_uv_islands(o.data):
        k += 1
        for f in isl:
            a.data[f].value = k


def island(n, l):
    at = n.new("ShaderNodeAttribute")
    at.attribute_name = "isl"
    return at.outputs["Fac"]


def shape(n, l):
    # R: worn edges (how far a 2.5 cm bevel bends the normal); G: coverage (1 on the islands); B: ambient occlusion.
    bv = n.new("ShaderNodeBevel")
    bv.inputs["Radius"].default_value = 0.025
    bv.samples = 8
    geo = n.new("ShaderNodeNewGeometry")
    dot = n.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    l.new(bv.outputs[0], dot.inputs[0])
    l.new(geo.outputs["True Normal"], dot.inputs[1])
    edge = n.new("ShaderNodeMath")
    edge.operation = "SUBTRACT"
    edge.inputs[0].default_value = 1
    l.new(dot.outputs["Value"], edge.inputs[1])
    ao = n.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = 0.18
    ao.samples = 16
    cmb = n.new("ShaderNodeCombineColor")
    l.new(edge.outputs[0], cmb.inputs[0])
    cmb.inputs[1].default_value = 1
    l.new(ao.outputs["AO"], cmb.inputs[2])
    return cmb.outputs[0]


det = bake(details)
shp = bake(shape)
isl = bake(island)[..., 0]

px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
c = px[..., :3].copy()
r, g, b = c[..., 0], c[..., 1], c[..., 2]
team = (b - np.maximum(r * 1.5, g)) > 0.02
mx, mn = c.max(-1), c.min(-1)
sat = (mx - mn) / np.maximum(mx, 1e-4)
valid = shp[..., 1] > 0.5
gold = valid & ~team & (r > b * 1.45) & (g > b * 1.1) & (mx > 0.3) & (sat > 0.25)
kilt = valid & ~team & ~gold & (sat < 0.22) & (mx > 0.55)
navy = valid & ~team & ~gold & ~kilt & (b > r) & (b > g) & (mx < 0.5)
rest = valid & ~team & ~gold & ~kilt & ~navy  # pale gold between the classes: shaded only


def shift(a, dy, dx):
    return np.roll(np.roll(a, dy, 0), dx, 1)


def grow_in(m, k):
    """m grown by k texels, each texel reached only from its own island."""
    o = m.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dy * dy + dx * dx <= k * k:
                o |= shift(m, dy, dx) & (np.abs(shift(isl, dy, dx) - isl) < 0.5)
    return o


def blur(a, k):
    o = np.zeros_like(a)
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            o += shift(a, dy, dx)
    return o / (2 * k + 1) ** 2


edge = np.clip(shp[..., 0] * 9, 0, 1)
ao = np.clip(shp[..., 2], 0, 1)
facet = np.clip(det[..., 0] / 0.06, 0, 1)
scratch = np.clip((det[..., 1] - 0.66) / 0.08, 0, 1)
fur = det[..., 2] - 0.5
lum = c @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
low = blur(lum, 6)  # broad shading, kept; the fine detail is added over it

out = c.copy()
# Gold: hammered facets, edges worn to pale bright gold, grime in the hollows, fine scratches.
G = out[gold]
G *= (0.86 + 0.14 * facet[gold])[:, None]
e = (0.75 * edge[gold])[:, None]
G = G * (1 - e) + np.array([1.0, 0.9, 0.6]) * np.maximum(G.max(-1, keepdims=True), 0.75) * e
grime = (0.65 * (1 - ao[gold]) ** 1.3)[:, None]
G = G * (1 - grime) + G * np.array([0.42, 0.3, 0.16]) * grime
G += (0.12 * scratch[gold])[:, None] * np.array([1.0, 0.95, 0.8])
out[gold] = G
# Kilt: folds shaded warm, a linen weave.
K = out[kilt]
a = ao[kilt][:, None]
K *= (0.42 + 0.58 * a ** 1.6) * (np.array([1.0, 0.97, 0.9]) * (1 - a) + a)
K *= (1 + 0.05 * (det[..., 2][kilt] - 0.5) + 0.03 * (scratch[kilt] - 0.3))[:, None]
out[kilt] = K
# Skin and jackal head: fur streaks, shading, a cool light on the ridges.
N = out[navy]
N *= (0.7 + 0.3 * ao[navy] + 0.3 * fur[navy])[:, None]
N += (0.1 * edge[navy])[:, None] * np.array([0.35, 0.38, 0.6])
out[navy] = N
out[rest] *= (0.7 + 0.3 * ao[rest])[:, None]
# Team cloth: its folds only.
out[team] *= (0.78 + 0.22 * ao[team])[:, None]
# Borders: a dark inlay line round the gold where it meets the skin or the cloth, a bright bevel just inside it.
ring = grow_in(gold, 2) & (navy | team)
out[ring] *= 0.45
rim = gold & grow_in(navy | team, 2)
out[rim] = np.minimum(out[rim] * 1.18 + 0.03, 1)
out = np.clip(out, 0, 1)

# The team mask, exactly as before: nothing new painted in the team colour, no team cloth left out.
r, g, b = out[..., 0], out[..., 1], out[..., 2]
leak = ~team & ((b - np.maximum(r * 1.5, g)) > 0.0)
r[leak] = b[leak] / 1.5 + 0.004
weak = team & ((b - np.maximum(r * 1.5, g)) <= 0.03)
b[weak] = np.maximum(b[weak], 0.06)
r[weak] = np.minimum(r[weak], (b[weak] - 0.03) / 1.5)
g[weak] = np.minimum(g[weak], b[weak] - 0.03)
assert not (~team & ((b - np.maximum(r * 1.5, g)) > 0.02)).any()
assert ((b - np.maximum(r * 1.5, g)) > 0.02)[team].all()
print("SETHTEX gold", round(float(gold.mean()), 3), "kilt", round(float(kilt.mean()), 3), "navy", round(float(navy.mean()), 3),
      "team", round(float(team.mean()), 3), "inlay", int(ring.sum()))
px[..., :3] = out
img.pixels[:] = px.ravel()
img.pack()
for o in objs:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=92)
