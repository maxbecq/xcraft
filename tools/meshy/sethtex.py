"""Seth (fiche v5, Meshy t2.5): his texture worked in detail, free and local (the user, 04/12).
The Meshy atlas is cut in many small islands, so every detail is made in 3D (object space) and baked into the atlas
with Cycles: no seam where an island ends. Baked: ambient occlusion, worn edges (Bevel normal against the true
normal), and the relief of three tileable textures the user painted in ChatGPT (04/12, xcraft-revues/dieux/seth/
textures: engraved hammered gold, pleated linen, short fur), projected on the three axes (their friezes, pleats and
fur run level or down the body). Only their relief is kept (luminance over its blur): the colours stay Seth's.
Each is laid on its own stuff, told apart by the texture's colour:
- the gold armour: hammered and engraved, its edges worn bright, grime in its hollows (the pale gold shoulder
  plates engraved more lightly);
- the white kilt: its folds shaded, fine pleats;
- the night-blue skin and jackal head: short fur, shading, a cool light on its ridges;
- the team cloth: its folds shaded only, and kept inside models.ts teamSkin's blue mask;
- borders: a dark inlay line round every gold part and a bright bevel just inside it;
- the sceptre: left smooth, as Meshy painted it.
No texel leaves or enters the team mask (b - max(1.5 r, g) > 0.02, tools/meshy/teamred.py).
Usage: Blender -b --factory-startup -P tools/meshy/sethtex.py -- in.glb out.glb TEXTURES_DIR
The whole chain, from Meshy's model (xcraft-revues/dieux/seth/seth-meshy-brut.glb):
  AXIS=1.6,2.4 blender ... normalize.py -- brut.glb n.glb 3.23 2048; teamred.py n.glb t.glb; sethprep.py t.glb s.glb;
  sethtex.py s.glb public/models/seth-meshy.glb xcraft-revues/dieux/seth/textures; SIZE=2048 bash tools/meshy/compress.sh public/models/seth-meshy.glb
"""
import sys

import bpy
import numpy as np
from bpy_extras.mesh_utils import mesh_linked_uv_islands

src, dst, tex_dir = sys.argv[sys.argv.index("--") + 1:][:3]
# Each texture's size on the body (m): a frieze about 10 cm high on the gold, about 3 cm pleats, short fur.
TILES = {"or": 0.5, "lin": 1.0, "pelage": 0.22}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
objs = [o for o in sc.objects if o.type == "MESH"]
skin = next(m for o in objs for m in o.data.materials if m.name == "meshy")
own = {o.name: o.data.materials[0] for o in objs}  # the sceptre has its own (sethprep.py)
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
        o.data.materials[0] = own[o.name]
    return a


def obj(n, s):
    """Object coordinates scaled per axis (Blender frame, z up)."""
    tc = n.new("ShaderNodeTexCoord")
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = s
    n.id_data.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    return mp.outputs[0]


def relief(name):
    """The texture's relief, tiling: its luminance over its own blur (wrapped round, 48 px), about 1."""
    im = bpy.data.images.load(f"{tex_dir}/seth-{name}.png")
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3] @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None, :]
    low = np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * 48) ** 2 * (fx * fx + fy * fy))))
    k = np.clip(a / np.maximum(low, 1e-3), 0.3, 2.0)
    out = bpy.data.images.new(f"relief-{name}", w, h, float_buffer=True, alpha=False)
    out.colorspace_settings.name = "Non-Color"
    out.pixels[:] = np.dstack([k, k, k, np.ones_like(k)]).ravel()
    return out


def details(n, l):
    # R, G, B: the relief of the gold, the linen and the fur, each box-projected at its own size.
    cmb = n.new("ShaderNodeCombineColor")
    for i, name in enumerate(("or", "lin", "pelage")):
        t = n.new("ShaderNodeTexImage")
        t.image = relief(name)
        t.projection = "BOX"
        t.projection_blend = 0.25
        l.new(obj(n, (1 / TILES[name],) * 3), t.inputs["Vector"])
        l.new(t.outputs["Color"], cmb.inputs[i])
    return cmb.outputs[0]


# Each UV island numbered (a face attribute), so the borders below stay inside one island: two islands side by side
# in the atlas are far apart on the body.
k = 0
pike = []  # the sceptre's islands: left as Meshy painted it (the user, 04/12: "Pas de texture sur la pique")
for o in objs:
    a = o.data.attributes.new("isl", "FLOAT", "FACE")
    for isl in mesh_linked_uv_islands(o.data):
        k += 1
        if o.name == "sceptre":
            pike.append(k)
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


edge = np.clip(shp[..., 0] * 9, 0, 1)
ao = np.clip(shp[..., 2], 0, 1)
engraved, pleats, fur = det[..., 0], det[..., 1], det[..., 2]

out = c.copy()
# Gold: hammered and engraved, edges worn to pale bright gold, grime in the hollows.
G = out[gold]
G *= (engraved[gold] ** 0.9)[:, None]
e = (0.75 * edge[gold])[:, None]
G = G * (1 - e) + np.array([1.0, 0.9, 0.6]) * np.maximum(G.max(-1, keepdims=True), 0.75) * e
grime = (0.65 * (1 - ao[gold]) ** 1.3)[:, None]
G = G * (1 - grime) + G * np.array([0.42, 0.3, 0.16]) * grime
out[gold] = G
# Kilt: folds shaded warm, fine pleats.
K = out[kilt]
a = ao[kilt][:, None]
K *= (0.42 + 0.58 * a ** 1.6) * (np.array([1.0, 0.97, 0.9]) * (1 - a) + a)
K *= (pleats[kilt] ** 0.8)[:, None]
out[kilt] = K
# Skin and jackal head: fur, shading, a cool light on the ridges.
N = out[navy]
N *= ((0.7 + 0.3 * ao[navy]) * fur[navy] ** 0.5)[:, None]
N += (0.1 * edge[navy])[:, None] * np.array([0.35, 0.38, 0.6])
out[navy] = N
out[rest] *= ((0.7 + 0.3 * ao[rest]) * engraved[rest] ** 0.5)[:, None]
# Team cloth: its folds only.
out[team] *= (0.78 + 0.22 * ao[team])[:, None]
# Borders: a dark inlay line round the gold where it meets the skin or the cloth, a bright bevel just inside it.
ring = grow_in(gold, 2) & (navy | team)
out[ring] *= 0.45
rim = gold & grow_in(navy | team, 2)
out[rim] = np.minimum(out[rim] * 1.18 + 0.03, 1)
out = np.clip(out, 0, 1)
smooth = np.isin(np.rint(isl), pike) & valid
out[smooth] = c[smooth]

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
      "team", round(float(team.mean()), 3), "inlay", int(ring.sum()), "pike", int(smooth.sum()))
px[..., :3] = out
img.pixels[:] = px.ravel()
img.pack()
for o in objs:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=92)
