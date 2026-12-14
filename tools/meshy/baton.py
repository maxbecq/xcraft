"""The Druide's staff as on its v3 board (the user, 14/12): a white shaft wound with slanted blue bands, a white collar
under a glowing cyan orb. Laid out like prop.py's poles, which the game's arm() expects: in glTF the head along +Z (here
Blender's -Y), the grip at the origin. Held at mid-height (the user, 14/12: « la main doit le saisir à mi hauteur »):
the butt 0.86 behind the grip, near the ground, the orb 0.94 ahead, over the head as on the board (models.ts grip 'staff').
Usage: Blender -b --factory-startup -P tools/meshy/baton.py -- out.glb
"""
import math
import sys

import bpy

dst = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb, glow=0.0, rough=0.45):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    if glow:
        p.inputs["Emission Color"].default_value = (*rgb, 1)
        p.inputs["Emission Strength"].default_value = glow
    return m


WHITE, BLUE, CYAN = mat("baton_blanc", (0.86, 0.87, 0.9)), mat("baton_bleu", (0.03, 0.22, 0.85)), mat("baton_orbe", (0.25, 0.95, 1.0), 3.0, 0.2)
parts = []


def cyl(r, y0, y1, m, tilt=0.0, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=abs(y1 - y0), location=(0, (y0 + y1) / 2, 0),
                                        rotation=(math.pi / 2 + tilt, 0, 0))
    o = bpy.context.object
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    parts.append(o)


R = 0.022
cyl(R, 0.86, -0.84, WHITE)                          # the shaft
for y in (0.64, 0.3, -0.08, -0.46):                  # slanted blue bands, a little proud of the shaft
    cyl(R * 1.12, y, y - 0.055, BLUE, math.radians(28))
cyl(R * 1.5, -0.82, -0.87, WHITE)                    # the collar under the orb
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.07, location=(0, -0.93, 0))
o = bpy.context.object
o.data.materials.append(CYAN)
for p in o.data.polygons:
    p.use_smooth = True
parts.append(o)
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
bpy.context.object.name = "baton"
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
