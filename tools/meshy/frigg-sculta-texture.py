"""Frigg étape 2 : le portrait de face A3 projeté sur la tête Sculta, cuit dans une texture.
La tête et les oreilles sont jointes, dépliées (Smart UV), puis chaque point reçoit la couleur du portrait à sa place
dans la vue de face (même cadrage que tete.py : zoom 800x960, k = 0.452/570), fondue vers la peau unie du portrait
à mesure que la surface se détourne de l'avant (côtés, dessous, arrière : les cheveux et le cou viendront à l'étape 3).
Usage : Blender -b --factory-startup -P tete-texture.py -- tete.glb portrait-face-800x960.png sortie.glb [taille]"""
import sys, bpy

A = sys.argv[sys.argv.index("--") + 1:]
src, ref, out = A[0], A[1], A[2]
SIZE = int(A[3]) if len(A) > 3 else 2048
K = 0.452 / 570
SKIN = (224 / 255, 149 / 255, 113 / 255)  # la joue du portrait (sRGB)
srgb = lambda c: ((c + 0.055) / 1.055) ** 2.4

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in obs: o.select_set(True)
bpy.context.view_layer.objects.active = obs[0]
# chaque objet est marqué avant la jointure : la tête dépliée en cylindre (couture unique à l'arrière du crâne, sous les
# cheveux), les oreilles dans une bande à part en bas de la texture
import math as m
for ob in obs:
    ob.data.uv_layers.new(name="UVMap") if not ob.data.uv_layers else None
    mw = ob.matrix_world; ear = ob.name.startswith("oreilles"); uv = ob.data.uv_layers[0].data
    for poly in ob.data.polygons:
        for li in poly.loop_indices:
            p = mw @ ob.data.vertices[ob.data.loops[li].vertex_index].co
            if ear:  # vue de côté de chaque oreille, gauche et droite côte à côte
                u = 0.25 + (0.5 if p.x > 0 else 0) + (p.y - 0.0) * 0.6 * (1 if p.x > 0 else -1)
                v = 0.06 + (p.z - 3.70) * 0.3
            else:
                a = m.atan2(p.x, -p.y)  # 0 devant, ±pi derrière
                u = 0.5 + a / (2 * m.pi) * 0.98
                v = 0.14 + (p.z - 3.54) / 0.47 * 0.85
            uv[li].uv = (u, v)
        us = [uv[li].uv[0] for li in poly.loop_indices]
        if not ear and max(us) - min(us) > 0.5:  # la face qui chevauche la couture : son bord gauche passe à droite
            for li in poly.loop_indices:
                if uv[li].uv[0] < 0.5: uv[li].uv = (uv[li].uv[0] + 0.98, uv[li].uv[1])
bpy.ops.object.join()
o = bpy.context.view_layer.objects.active; o.name = o.data.name = "tete"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
# normales recalculées (celles du loft rayent le visage de bandes) : sommets soudés, lissage simple
bpy.ops.mesh.remove_doubles(threshold=1e-5)
bpy.ops.object.mode_set(mode="OBJECT"); bpy.ops.mesh.customdata_custom_splitnormals_clear(); bpy.ops.object.shade_smooth()

img = bpy.data.images.new("tete-peau", SIZE, SIZE); img.colorspace_settings.name = "sRGB"
mat = bpy.data.materials.new("peau"); mat.use_nodes = True; nt = mat.node_tree; N = nt.nodes; L = nt.links
o.data.materials.clear(); o.data.materials.append(mat)
bsdf = N["Principled BSDF"]; outn = N["Material Output"]
geo = N.new("ShaderNodeNewGeometry"); sep = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Position"], sep.inputs[0])
def math(op, a, b, name=None):
    m = N.new("ShaderNodeMath"); m.operation = op
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)): m.inputs[i].default_value = v
        else: L.new(v, m.inputs[i])
    return m.outputs[0]
u = math("ADD", math("MULTIPLY", sep.outputs[0], 1 / (800 * K)), 404 / 800)          # x -> X/800
v = math("SUBTRACT", 1 - 35 / 960, math("MULTIPLY", math("SUBTRACT", 4.0, sep.outputs[2]), 1 / (960 * K)))
cmb = N.new("ShaderNodeCombineXYZ"); L.new(u, cmb.inputs[0]); L.new(v, cmb.inputs[1])
tex = N.new("ShaderNodeTexImage"); tex.image = bpy.data.images.load(ref); tex.extension = "EXTEND"; tex.interpolation = "Cubic"
L.new(cmb.outputs[0], tex.inputs[0])
nsep = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Normal"], nsep.inputs[0])
f = math("MULTIPLY", math("SUBTRACT", math("MULTIPLY", nsep.outputs[1], -1.0), 0.30), 1 / 0.30); N[f.node.name].use_clamp = True
# au-dessus de la racine des cheveux (190 px), le portrait montre cheveux et diadème : peau unie (cheveux à l'étape 3)
hl = math("MULTIPLY", math("SUBTRACT", sep.outputs[2], 4.0 - (175 - 35) * K), 1 / (20 * K)); N[hl.node.name].use_clamp = True
f = math("MULTIPLY", f, math("SUBTRACT", 1.0, hl))
mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"; L.new(f, mix.inputs["Factor"])
mix.inputs["A"].default_value = (*map(srgb, SKIN), 1); L.new(tex.outputs["Color"], mix.inputs["B"])
em = N.new("ShaderNodeEmission"); L.new(mix.outputs["Result"], em.inputs[0]); L.new(em.outputs[0], outn.inputs["Surface"])
bake = N.new("ShaderNodeTexImage"); bake.image = img; N.active = bake

sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4
sc.render.bake.margin = 16
bpy.ops.object.bake(type="EMIT")
img.filepath_raw = out[:-4] + "-peau.png"; img.file_format = "PNG"; img.save()

# le matériau final : la texture cuite, peau mate
for n in (em, mix, tex, cmb, geo, sep, nsep): N.remove(n)
for n in list(N):
    if n.type == "MATH": N.remove(n)
L.new(bake.outputs["Color"], bsdf.inputs["Base Color"]); L.new(bsdf.outputs[0], outn.inputs["Surface"])
bsdf.inputs["Roughness"].default_value = 0.6
bpy.ops.export_scene.gltf(filepath=out, use_selection=False, export_format="GLB")
print("->", out)
