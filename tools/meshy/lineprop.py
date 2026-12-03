"""A long straight weapon modelled with the body split off as a mesh of its own, by a line rather than a box (the
Walkyrie's spear, held across her, 04/12: a box round it took her armour plates too). Every loose part of the mesh
lying wholly within R of the segment A-B (glTF frame) goes into the new mesh NAME, which the rig's props bind to an
arm and the game can hide while the weapon is thrown.
Usage: Blender -b --factory-startup -P tools/meshy/lineprop.py -- in.glb out.glb NAME ax ay az bx by bz R
"""
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import intersect_point_line

a = sys.argv[sys.argv.index("--") + 1:]
src, dst, name = a[:3]
A, B, R = Vector(map(float, a[3:6])), Vector(map(float, a[6:9])), float(a[9])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda m: len(m.data.vertices))
bm = bmesh.new()
bm.from_mesh(o.data)
bm.verts.ensure_lookup_table()


def near(p):
    g = Vector((p.x, p.z, -p.y))  # Blender z-up to glTF y-up
    q, t = intersect_point_line(g, A, B)
    return 0 <= t <= 1 and (g - q).length < R


seen, take = set(), set()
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
    if all(near(o.matrix_world @ u.co) for u in part):
        take.update(part)
for f in bm.faces:
    f.select = all(u in take for u in f.verts)
bm.to_mesh(o.data)
bm.free()
bpy.context.view_layer.objects.active = o
o.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
prop = next(p for p in bpy.context.scene.objects if p.type == "MESH" and p is not o)
prop.name = prop.data.name = name
print("LINEPROP", name, len(prop.data.vertices), "of", len(o.data.vertices) + len(prop.data.vertices))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
