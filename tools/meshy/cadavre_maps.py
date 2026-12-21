"""Puts cadavre_grade.py's base colour and emissive maps on the Cadavre réanimé's rigged body (its only material),
skeleton and clips kept. Usage: Blender -b --factory-startup -P tools/meshy/cadavre_maps.py -- SRC.glb BASE.png EMIT.png DST.glb
"""
import sys

import bpy

src, base, emit, dst = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for a in bpy.data.actions:
    a.use_fake_user = True
for o in [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("char1")]:
    bpy.data.objects.remove(o, do_unlink=True)  # the importer's stray icosphere
mat = next(o for o in bpy.data.objects if o.name.startswith("char1")).active_material
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = nodes["Principled BSDF"]
tex = bsdf.inputs["Base Color"].links[0].from_node
tex.image = bpy.data.images.load(base)
glow = nodes.new("ShaderNodeTexImage")
glow.image = bpy.data.images.load(emit)
links.new(glow.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_animation_mode="ACTIONS")
