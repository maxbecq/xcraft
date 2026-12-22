"""The Quadripode's Lance-roquettes: the socles' module (public/models/zw_roquettes.glb) without its four rods, its
aerial's pin and its feet, each cut closed (the user 22/12: « Retire les tiges de la batterie, on part du principe
qu'elle est automatisée. »). In the module's own frame, so render/units.ts mounts it as the whole one.

  node tools/meshy/plainglb.mjs public/models/zw_roquettes.glb /tmp/plain.glb
  blender -b --factory-startup -P tools/blender/z_roquettes_dos.py -- /tmp/plain.glb /tmp/dos.glb
  npx @gltf-transform/cli@4.1.1 meshopt /tmp/dos.glb public/models/zw_roquettes_dos.glb
"""
import sys

import bmesh
import bpy
from mathutils import Vector

src, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(o for o in bpy.data.objects if o.type == "MESH")
bpy.context.view_layer.objects.active = o
o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bm = bmesh.new()
bm.from_mesh(o.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)  # one skin again, its UVs kept by corner
uv = bm.loops.layers.uv.active


def close(edges):
    """Each hole along `edges` closed, one flat patch of the metal round it."""
    for f in bmesh.ops.holes_fill(bm, edges=edges, sides=0)["faces"]:
        side = next(l for e in f.edges for g in e.link_faces if g != f for l in g.loops if l.vert in f.verts)
        f.material_index = side.face.material_index
        for l in f.loops:
            l[uv].uv = side[uv].uv


def cut(co, no, near=lambda p: True):
    """What stands beyond the plane goes, of the faces with a point in `near` (glTF frame: x, y up, z front); closed."""
    P = lambda v: (v.co.x, v.co.z, -v.co.y)
    faces = [f for f in bm.faces if any(near(P(v)) for v in f.verts)]
    geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
    edge = lambda: {e for e in bm.edges if e.is_boundary}
    open_ = edge()
    x, y, z = co
    a, b, c = no
    bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=Vector((x, -z, y)), plane_no=Vector((a, -c, b)), clear_outer=True)
    close([e for e in edge() if e not in open_])


print("open edges as made", sum(e.is_boundary for e in bm.edges))
for s in (-1, 1):
    cut((s * 0.252, 0, 0), (s, 0, 0), lambda p: p[1] > 0.07 and p[2] < 0.25)                       # the four rods
    stub = [v for v in bm.verts if v.co.x * s > 0.217 and v.co.z > 0.312 and v.co.y > 0.1]             # the upper ones' feet
    rim = {e for v in stub for f in v.link_faces for e in f.edges if not any(w in stub for w in e.verts)}
    bmesh.ops.delete(bm, geom=stub, context="VERTS")
    close([e for e in rim if e.is_valid and e.is_boundary])
    print("stub", s, "left open", [[tuple(round(c, 3) for c in v.co) for v in e.verts] for e in rim if e.is_valid and e.is_boundary])
cut((0, 0.394, 0), (0, 1, 0), lambda p: abs(p[0]) < 0.02 and p[1] > 0.4)                          # the aerial's pin
cut((0, 0.072, 0), (0, -1, 0))                                                                    # the feet
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
print("triangles", len(bm.faces), "open edges", sum(e.is_boundary for e in bm.edges))
bm.to_mesh(o.data)
bm.free()
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True)
