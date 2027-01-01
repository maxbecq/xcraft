"""The Sanctuaire's small pyramid, at the scale of the game's men (the user, 01/01): the great one's two upper tiers and its
shrine alone, so that its steps, door and shrine are larger on the same ground. Same paint: the geometry only, its material is
read from the great one's file (render/sanctuary.ts).
node tools/blender/sanctuaire/pyramide_basse.mjs (unpacks, runs this, packs)"""
import bmesh
import bpy
import sys

src, out = sys.argv[sys.argv.index('--') + 1:]
CUT = -0.215  # just over the second tier's ledge, in the great one's own units
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    o.data.transform(o.matrix_world)
    o.parent = None
    o.matrix_world.identity()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, CUT), plane_no=(0, 0, -1), clear_outer=True)
    # shards of fallen stones cut off from the building: an island whose top is not clearly over the cut
    bm.verts.ensure_lookup_table()
    seen = set()
    for v in bm.verts[:]:
        if not v.is_valid or v in seen:
            continue
        isle, todo = {v}, [v]
        while todo:
            for e in todo.pop().link_edges:
                for w in e.verts:
                    if w not in isle:
                        isle.add(w)
                        todo.append(w)
        seen |= isle
        o.data.update()
        if max(w.co.z for w in isle) < CUT + 0.03:
            bmesh.ops.delete(bm, geom=list(isle), context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='PLACEHOLDER', export_yup=True)
