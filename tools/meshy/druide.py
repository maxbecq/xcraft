"""The Druide v3 from its validated board (the user, 14/12: « pas de bras gauche »): Meshy's A-pose gave it both hands;
the left one is taken off (every vertex mostly weighted to the left hand or its fingers), its sleeve hanging empty. Its
staff is the game's own `baton`, put in the right hand (models.ts arm).
Usage: Blender -b --factory-startup -P tools/meshy/druide.py -- <packed druide>.glb out.glb
"""
import sys

import bmesh
import bpy

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
gone = 0
for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
    hand = {g.index for g in o.vertex_groups if g.name.startswith("LeftHand")}
    bm = bmesh.new()
    bm.from_mesh(o.data)
    dl = bm.verts.layers.deform.active
    if not hand or dl is None:
        bm.free()
        continue
    drop = [v for v in bm.verts if v[dl] and max(v[dl].items(), key=lambda kv: kv[1])[0] in hand]
    gone += len(drop)
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
assert gone > 0, "no left-hand vertex found"
print("LEFT HAND VERTICES REMOVED", gone)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_animation_mode="ACTIONS")
