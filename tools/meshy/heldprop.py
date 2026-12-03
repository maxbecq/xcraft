"""A weapon modelled with the body (Meshy) split off as a mesh of its own, so the rig binds it whole to one arm
(godrig.ts props) instead of spreading it over the hips, legs and arm, where it stretched (the Minotaure's axe, 03/12).
The weapon's pieces are the mesh's loose parts lying wholly in a box (glTF frame: x, y up, z forward); run again
on its output with another box to split more pieces: Blender names them <NAME>.001, which the rig's props
still match by their start.
Usage: Blender -b --factory-startup -P tools/meshy/heldprop.py -- in.glb out.glb NAME xmin xmax ymin ymax zmin zmax
"""
import sys

import bmesh
import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
src, dst, name = a[:3]
lo, hi = [float(v) for v in a[3:9:2]], [float(v) for v in a[4:9:2]]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = max((o for o in bpy.context.scene.objects if o.type == "MESH" and not o.name.startswith(name)), key=lambda m: len(m.data.vertices))
bm = bmesh.new()
bm.from_mesh(o.data)
bm.verts.ensure_lookup_table()
seen, take = set(), []
for v in bm.verts:
    if v.index in seen:
        continue
    part, stack = [], [v]
    seen.add(v.index)
    while stack:
        u = stack.pop()
        part.append(u)
        for e in u.link_edges:
            w = e.other_vert(u)
            if w.index not in seen:
                seen.add(w.index)
                stack.append(w)
    pts = [o.matrix_world @ u.co for u in part]
    gl = [(p.x, p.z, -p.y) for p in pts]  # Blender z-up to glTF y-up
    if all(lo[k] <= q[k] <= hi[k] for q in gl for k in range(3)):
        take += part
for f in bm.faces:
    f.select = all(u in set(take) for u in f.verts)
bm.to_mesh(o.data)
bm.free()
bpy.context.view_layer.objects.active = o
o.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
old = [p for p in bpy.context.scene.objects if p.type == "MESH" and p.name.startswith(name)]
prop = next(p for p in bpy.context.scene.objects if p.type == "MESH" and p is not o and p not in old)
prop.name = prop.data.name = name
print("HELDPROP", name, len(prop.data.vertices), "of", len(o.data.vertices) + len(prop.data.vertices))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
