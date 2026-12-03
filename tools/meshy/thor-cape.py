"""Thor B3's cape made to hang (the user, 03/12: its puffed bell shape looked odd, it should fall in a drape).
Meshy left it a smooth tent flaring out round him. Here its vertices (the team-blue texels thor-norm.py painted) are
drawn in towards the body as they go down (less flare at the hem, less depth behind), and given vertical folds
deepening towards the hem. Runs on thor-norm.py's output; the result goes to public/models as it is, NOT through
tools/meshy/compress.sh (its quantized positions break the procedural rig in godrig.ts).
Usage: Blender -b --factory-startup -P thor-cape.py -- in.glb out.glb"""
import sys, math, bpy, numpy as np
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
img = next(iter(bpy.data.images)); w, h = img.size
pix = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
me = body.data
uv = me.uv_layers.active.data
blue = np.zeros(len(me.vertices), dtype=bool)
for poly in me.polygons:
    for li in poly.loop_indices:
        u, v = uv[li].uv
        r, g, b = pix[min(h - 1, max(0, int(v * h))), min(w - 1, max(0, int(u * w))), :3]
        if b > r + 0.15 and b > g + 0.1:
            blue[me.loops[li].vertex_index] = True
print("cape vertices", int(blue.sum()), "of", len(me.vertices))
# Meshy's own normals, kept on the body (worked out again, it looks faceted); the cape's are redone once moved.
orig = [tuple(n.vector) for n in me.corner_normals]
# Blender frame: z up, -y the front (glTF +z), +y behind. Per height band, the cape's widest reach sideways and behind
# is brought to a hanging profile: as wide as the pauldrons under them, a little wider at the hem (a trapezoid, not
# an egg), never closer than a hand's breadth to the body inside it.
co = np.array([v.co[:] for v in me.vertices])
band = lambda z: int(max(0.0, z) / 0.1)
nb = band(co[:, 2].max()) + 1
cx, cy, bx, by = (np.zeros(nb) for _ in range(4))
for i, (x, y, z) in enumerate(co):
    k = band(z)
    if blue[i]:
        cx[k] = max(cx[k], abs(x)); cy[k] = max(cy[k], y)
    else:
        bx[k] = max(bx[k], abs(x)); by[k] = max(by[k], y)
TOP, HEM = 3.25, 0.0
def profile(z, at_top, at_hem):
    t = min(1.0, max(0.0, (TOP - z) / (TOP - HEM)))
    return at_top + (at_hem - at_top) * t
for i, vert in enumerate(me.vertices):
    if not blue[i]:
        continue
    x, y, z = vert.co
    if z > TOP:
        continue
    k = band(z)
    want_x = max(profile(z, 1.05, 1.22), bx[k] + 0.08)
    want_y = max(profile(z, 0.55, 0.85), by[k] + 0.1)
    fx = min(1.0, want_x / cx[k]) if cx[k] > 0 else 1.0
    fy = min(1.0, want_y / cy[k]) if cy[k] > 0 else 1.0
    # Eased in below the shoulders, so the cape still sits on them.
    e = min(1.0, (TOP - z) / 0.6)
    x *= 1 + (fx - 1) * e
    if y > 0:
        y *= 1 + (fy - 1) * e
    # Folds hanging from the shoulders: a ripple across the back, deeper towards the hem.
    t = min(1.0, max(0.0, (TOP - z) / TOP))
    if y > 0:
        a = math.atan2(y, x)
        rr = math.hypot(x, y) + 0.09 * t * math.sin(a * 8)
        x, y = rr * math.cos(a), rr * math.sin(a)
    vert.co = (x, y, z)
me.update()
bpy.context.view_layer.objects.active = body
body.select_set(True)
if me.has_custom_normals:
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.shade_smooth()
fresh = [tuple(n.vector) for n in me.corner_normals]
me.normals_split_custom_set([fresh[li] if blue[l.vertex_index] else orig[li] for li, l in enumerate(me.loops)])
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True)
print("cape draped ->", dst)
