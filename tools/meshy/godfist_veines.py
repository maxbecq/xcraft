"""The common fists' skin cleaned and given the face's gold veins (the user on Osiris v9, 15/12: « Nettoie un peu la
texture des mains qui a des tâches et ajoute les veines dorées du visage sur les mains »).
Usage: Blender -b --factory-startup -P godfist_veines.py -- in.glb out.glb [k=v ...]
  keep=0.25   how much of the mould's light and shade stays (its patches were Odin's painted skin)
  skin=0.365,0.463,0.224   the skin, sRGB (Osiris's face)       gold=0.74,0.57,0.27   the veins, sRGB
  scale=9 width=0.007 sparse=0.45 detail=1 dist=0.2   the veins: ridges of a 3D noise (m^-1), their half-width in noise units,
                                     how much of the ridge network a second, slower noise keeps
  res=1024   the baked texture's size
Each material named poing* gets its texture rebaked (emission bake, so no light in it): the cleaned skin, the veins
drawn in object space so they run on across the UV islands' seams."""
import sys, bpy, numpy as np

a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[:2]
A = dict(x.split("=", 1) for x in a[2:])
f = lambda k, d: float(A.get(k, d))
rgb = lambda k, d: [float(x) for x in A.get(k, d).split(",")]
lin = lambda c: [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.samples = 4; sc.cycles.device = "CPU"
sc.render.bake.margin = 8
skin, gold = rgb("skin", "0.365,0.463,0.224"), rgb("gold", "0.74,0.57,0.27")
res = int(f("res", 1024))

for mi, mat in enumerate(body.data.materials):
    if not mat or not mat.name.startswith("poing"): continue
    nt = mat.node_tree; N, L = nt.nodes, nt.links
    pb = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    tex = pb.inputs["Base Color"].links[0].from_node
    # the clean skin: the mould's shade kept at `keep`, its blotches gone
    img = tex.image; w, h = img.size
    px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    Y = px[..., :3] @ [0.3, 0.59, 0.11]
    on = (px[..., 3] > 0.5) & (Y > 0.02)  # the painted texels, not the black between the islands
    m = float(np.median(Y[on])) if on.any() else 1.0
    k = np.clip(1 + f("keep", 0.25) * (Y / max(m, 1e-3) - 1), 0.6, 1.2)
    px[..., :3] = k[..., None] * np.array(skin)
    img.pixels.foreach_set(px.ravel()); img.update()
    # the veins: thin ridges of a noise in object space, thinned out by a slower one
    tc = N.new("ShaderNodeTexCoord")
    n1 = N.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = f("scale", 9)
    n1.inputs["Detail"].default_value = f("detail", 1); n1.inputs["Distortion"].default_value = f("dist", 0.2)
    n2 = N.new("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = f("scale", 9) / 4
    L.new(tc.outputs["Object"], n1.inputs["Vector"]); L.new(tc.outputs["Object"], n2.inputs["Vector"])
    d = N.new("ShaderNodeMath"); d.operation = "SUBTRACT"; d.inputs[1].default_value = 0.5
    L.new(n1.outputs["Fac"], d.inputs[0])
    ab = N.new("ShaderNodeMath"); ab.operation = "ABSOLUTE"; L.new(d.outputs[0], ab.inputs[0])
    ridge = N.new("ShaderNodeMapRange"); wd = f("width", 0.007)
    ridge.inputs["From Min"].default_value = wd; ridge.inputs["From Max"].default_value = wd * 0.4
    L.new(ab.outputs[0], ridge.inputs["Value"])
    keep = N.new("ShaderNodeMapRange"); sp = f("sparse", 0.45)
    keep.inputs["From Min"].default_value = sp; keep.inputs["From Max"].default_value = sp + 0.08
    L.new(n2.outputs["Fac"], keep.inputs["Value"])
    mask = N.new("ShaderNodeMath"); mask.operation = "MULTIPLY"
    L.new(ridge.outputs[0], mask.inputs[0]); L.new(keep.outputs[0], mask.inputs[1])
    mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
    L.new(mask.outputs[0], mix.inputs["Factor"]); L.new(tex.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (*lin(gold), 1)
    # bake it, the emission only, into a new image on the same UVs
    out = next(n for n in N if n.type == "OUTPUT_MATERIAL")
    em = N.new("ShaderNodeEmission"); L.new(mix.outputs[2], em.inputs["Color"])
    L.new(em.outputs[0], out.inputs["Surface"])
    baked = bpy.data.images.new(mat.name + "_veines", res, res)
    bn = N.new("ShaderNodeTexImage"); bn.image = baked
    for n in N: n.select = False
    bn.select = True; N.active = bn
    # only this material's faces: a copy of the body that keeps them alone
    for o in bpy.context.selected_objects: o.select_set(False)
    tmp = body.copy(); tmp.data = body.data.copy(); sc.collection.objects.link(tmp)
    tmp.modifiers.clear()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(tmp.data)
    bmesh.ops.delete(bm, geom=[fc for fc in bm.faces if fc.material_index != mi], context="FACES")
    bm.to_mesh(tmp.data); bm.free()
    for j in range(len(tmp.data.materials)):  # a bake blanks every slot's active image, faces or not
        if j != mi: tmp.data.materials[j] = None
    tmp.select_set(True); bpy.context.view_layer.objects.active = tmp
    bpy.ops.object.bake(type="EMIT")
    bpy.data.objects.remove(tmp)
    baked.pack()
    # the material back to its own shading, the baked image as its base colour
    for n in (tc, n1, n2, d, ab, ridge, keep, mask, mix, em): N.remove(n)
    L.new(pb.outputs[0], out.inputs["Surface"])
    tex.image = baked
    N.remove(bn)
    print("veines", mat.name, flush=True)

bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
