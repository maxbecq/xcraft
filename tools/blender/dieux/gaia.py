"""Gaïa X-D for the game, low-poly and flat-coloured like Thor.

Source: xcraft-revues/dieux/gaia/X/gaia-XD-face.png (board gaia-X-planche.jpg, column D). Five masses that read at game
distance (the Meshy P was judged "fouillie, illisible"): a pale hood and featureless face; a pale slim bust and arms; a
sash, the only team colour (blue in the texture, the game recolours it: render/models.ts teamSkin); a pale bell robe
with the embroidered vines of the étoffe, darkened and thickened; a dark forest closing the hem to the ground, brown
roots climbing in diagonals, a few round trees at the sides. Against the 2D: hands end at 0.55 of the height, no crown,
no ivy on the head; the back is deduced (hood down the back, plain robe, the forest lower behind).

3.5 high (0.85 of Thor's 4.1), feet at 0, centred, facing -Y in Blender (+Z in glTF, as thor-meshy.glb). One material
named "meshy" with one 1024x512 atlas: the robe's cloth below, a strip of flat swatches above.
For the rig (render/godrig.ts): body no wider than |x| 0.42 above the waist, arms from |x| 0.46 out (asserted below).

Usage (from the repo root):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/dieux/gaia.py -- out.glb [shots_dir]
With shots_dir: renders with the sash red as on the board (the GLB keeps it blue): flat front, then front, side, back,
game view and beside Thor from the game camera (ortho, 35° up).
"""
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "public/models/gaia-meshy.glb"
SHOTS = argv[1] if len(argv) > 1 else None
# The embroidery drawn flat (Mistral X4-2); without it the robe is plain cloth.
ETOFFE = os.environ.get("GAIA_ETOFFE", "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/gaia/X/mistral-gaia-X4-etoffe-2.png")

H = 3.5  # 0.85 of Thor's 4.1
SY = 0.85  # the bell and the forest are a little shallower than wide
WAIST = 2.1  # top of the bell, under the sash
BODY_MAX_X, ARM_MIN_X = 0.42, 0.46

# Nothing bluish but the team swatch (teamSkin recolours blue - max(1.5 red, green) > 0.05).
# A notch darker than the board: the game's sun and bloom washed the pale body out to white and the ivy to lime.
COLORS = {
    "pale": 0xD2DEB8, "light": 0xE2EACC, "shade": 0xB2C294, "deep": 0x8EA270,
    "team": 0x2A50C8,
    "ivy_dark": 0x132A0F, "ivy_mid": 0x213F18, "ivy_light": 0x365E1F,
    "root": 0x6E4A28, "root_dark": 0x442D1A,
    "crown": 0x4C7828, "crown_dark": 0x284A18,
}
VINE = 0x27451A
NAMES = list(COLORS)
TW, TH, ROBE_ROWS, SW = 1024, 512, 448, 64  # atlas: robe cloth on rows 0..447, 64 px swatches above (JPEG blocks)

bpy.ops.wm.read_factory_settings(use_empty=True)


def rgb(h):
    return [((h >> i) & 255) / 255 for i in (16, 8, 0)]


def atlas():
    px = np.ones((TH, TW, 4), dtype=np.float32)
    px[:, :, :3] = rgb(COLORS["pale"])
    if os.path.exists(ETOFFE):
        src = bpy.data.images.load(ETOFFE)
        src.scale(TW, ROBE_ROWS)
        a = np.empty(TW * ROBE_ROWS * 4, dtype=np.float32)
        src.pixels.foreach_get(a)
        a = a.reshape(ROBE_ROWS, TW, 4)
        lum = a[:, :, :3] @ np.array([0.3, 0.6, 0.1], dtype=np.float32)
        mask = np.clip((0.8 - lum) / 0.25, 0, 1)
        # Thicker stems and leaves: they must survive a unit 80 px tall.
        for _ in range(3):
            m = mask.copy()
            m[1:] = np.maximum(m[1:], mask[:-1]); m[:-1] = np.maximum(m[:-1], mask[1:])
            m[:, 1:] = np.maximum(m[:, 1:], mask[:, :-1]); m[:, :-1] = np.maximum(m[:, :-1], mask[:, 1:])
            mask = m
        mask[:, :3] = mask[:, 3:4]; mask[:, -3:] = mask[:, -4:-3]  # the photo's dark edges
        pale, vine = np.array(rgb(COLORS["pale"]), dtype=np.float32), np.array(rgb(VINE), dtype=np.float32)
        px[:ROBE_ROWS, :, :3] = pale + (vine - pale) * mask[:, :, None]
        bpy.data.images.remove(src)
    else:
        print("GAIA: étoffe not found, plain robe:", ETOFFE)
    for i, n in enumerate(NAMES):
        px[ROBE_ROWS:, i * SW:(i + 1) * SW, :3] = rgb(COLORS[n])
    blue = px[:, :, 2] - np.maximum(1.5 * px[:, :, 0], px[:, :, 1]) > 0.0
    i = NAMES.index("team")
    assert blue[ROBE_ROWS:, i * SW:(i + 1) * SW].all() and blue.sum() == SW * SW, "only the sash may be blue (team colour)"
    img = bpy.data.images.new("gaia_atlas", TW, TH)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def material(img):
    m = bpy.data.materials.new("meshy")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.9
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


IMG = atlas()
MAT = material(IMG)
PARTS = []
ARMS = []


def finish(o, name=None):
    """One material; with a name, every UV on that colour's swatch centre."""
    me = o.data
    if not me.uv_layers:
        me.uv_layers.new()
    me.uv_layers[0].name = "UVMap"  # one name everywhere, or the join drops the UVs
    if name:
        u = (NAMES.index(name) + 0.5) * SW / TW
        for loop in me.uv_layers[0].data:
            loop.uv = (u, (ROBE_ROWS + SW / 2) / TH)
    me.materials.clear()
    me.materials.append(MAT)
    for p in me.polygons:
        p.use_smooth = False
    PARTS.append(o)
    return o


def blob(name, r, loc, scale=(1, 1, 1), sub=1, jitter=0.0, seed=0):
    """A faceted lump (icosphere), optionally knocked about so foliage does not read as balls."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    if jitter:
        rnd = random.Random(seed)
        for v in o.data.vertices:
            v.co *= 1 + rnd.uniform(-jitter, jitter)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return finish(o, name)


def limb(name, a, b, r0, r1, v=6):
    """A tapered faceted cylinder from a to b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r0, radius2=r1, depth=d.length, location=(a + b) / 2)
    o = bpy.context.active_object
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return finish(o, name)


def tube(name, pts, radii, v=5):
    """One faceted tube through the points (a root): no broken joints."""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        q = d.to_track_quat("Z", "Y")
        rings.append([bm.verts.new(p + q @ Vector((math.cos(2 * math.pi * k / v), math.sin(2 * math.pi * k / v), 0)) * radii[i]) for k in range(v)])
    for a, b in zip(rings, rings[1:]):
        for k in range(v):
            bm.faces.new((a[k], a[(k + 1) % v], b[(k + 1) % v], b[k]))
    bm.faces.new(rings[-1])
    bm.faces.new(reversed(rings[0]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return finish(o, name)


def lathe(name, profile, n, sy, warp=None, uv=None):
    """Rings of n points through (z, radius) pairs, closed top and bottom; warp moves a point, uv maps one (robe)."""
    bm = bmesh.new()
    rings = []
    for z, r in profile:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            p = Vector((math.sin(a) * r, -math.cos(a) * r * sy, z))
            ring.append(bm.verts.new(warp(p, a) if warp else p))
        rings.append(ring)
    layer = bm.loops.layers.uv.new() if uv else None
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            if uv:
                for loop, (ii, kk) in zip(f.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                    loop[layer].uv = uv(2 * math.pi * ii / n, profile[kk][0])
    bm.faces.new(rings[-1])
    bm.faces.new(reversed(rings[0]))
    me = bpy.data.meshes.new(name or "robe")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(me.name, me)
    bpy.context.collection.objects.link(o)
    return finish(o, name)


# ------------------------------------------------------------------ the bell and what grows on it
BELL = [(0.0, 1.18), (0.45, 1.04), (0.9, 0.87), (1.3, 0.70), (1.65, 0.55), (1.9, 0.43), (WAIST, 0.33)]


def bell_r(z):
    for (z0, r0), (z1, r1) in zip(BELL, BELL[1:]):
        if z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return BELL[-1][1]


def on_bell(deg, z, off=0.0):
    a = math.radians(deg)
    r = bell_r(z) + off
    return Vector((math.sin(a) * r, -math.cos(a) * r * SY, z))


def robe():
    """The pale bell, the étoffe wrapped once across its front half; the back is plain (the forest hides the sides)."""
    def uv(a, z):
        t = a / math.pi  # 0 front, 1 back, 2 front again
        u = 0.5 + t if t <= 0.5 else (1.5 - t if t <= 1.5 else t - 1.5)
        v = min(max((z - 0.5) / (WAIST + 0.1 - 0.5), 0.0), 1.0)
        if 0.5 < t < 1.5:
            v = 1.0  # the top of the étoffe: bare cloth
        return (0.004 + u * 0.992, (1 + v * (ROBE_ROWS - 2)) / TH)
    o = lathe(None, BELL, 16, SY, uv=uv)
    # top and bottom caps: plain cloth
    uvs = o.data.uv_layers[0].data
    for p in o.data.polygons:
        if len(p.vertices) > 4:
            for li in p.loop_indices:
                uvs[li].uv = ((NAMES.index("pale") + 0.5) * SW / TW, (ROBE_ROWS + SW / 2) / TH)


def forest_top(deg):
    """How high the forest climbs the robe: low at the front centre, up the diagonals to the sides, lower behind."""
    d = abs((deg + 180) % 360 - 180)
    if d <= 80:
        return 0.3 + 1.55 * min(d / 65, 1)
    return 1.85 - 1.1 * min((d - 80) / 70, 1)


def forest():
    """A closed mound round the hem: a dark skirt, big ivy lumps darker below and lighter on top, roots, trees."""
    lathe("ivy_dark", [(0.0, 1.55), (0.3, 1.4), (0.62, 1.1)], 14, SY,
          warp=lambda p, a: p * (1 + 0.06 * math.sin(a * 5)))
    rnd = random.Random(7)
    for i, deg in enumerate(range(-170, 181, 20)):
        top = forest_top(deg)
        z, k = 0.22, 0
        while z < top:
            t = z / 1.9
            r = 0.40 - 0.2 * t
            last = z + 0.34 >= top
            name = "ivy_light" if last and z > 0.8 and rnd.random() < 0.45 else ("ivy_dark" if k == 0 else "ivy_mid")
            p = on_bell(deg + rnd.uniform(-5, 5), z, 0.12 + 0.22 * (1 - t) ** 2)
            blob(name, r, p, (1.15, 1.15, 0.8), sub=1, jitter=0.2, seed=i * 10 + k)
            z += 0.34 + 0.06 * k
            k += 1
    # Roots: diagonal bands from the foot of the mound up the robe, never flat on the ground.
    roots = [(-8, -62, 1.95, "root"), (12, 66, 2.0, "root"), (-38, -92, 1.55, "root_dark"), (36, 96, 1.6, "root_dark"),
             (-20, 20, 0.85, "root_dark"), (150, 105, 1.4, "root"), (-150, -108, 1.35, "root"), (178, 215, 1.0, "root_dark")]
    for i, (a0, a1, ztop, name) in enumerate(roots):
        n = 9
        pts = []
        for s in range(n + 1):
            t = s / n
            z = 0.2 + (ztop - 0.2) * t
            deg = a0 + (a1 - a0) * t + 12 * math.sin(t * 2.5 * math.pi + i)
            pts.append(on_bell(deg, z, 0.05 + 0.42 * (1 - t) + 0.3 * math.sin(math.pi * t)))  # over the ivy below, on the cloth above
        tube(name, pts, [0.14 - 0.095 * s / n for s in range(n + 1)])
        if ztop > 1.3:  # ivy follows the long roots up the robe
            for k, s in enumerate((6, 8)):
                blob("ivy_mid" if k == 0 else "ivy_light", 0.15 - 0.03 * k, pts[s] + Vector((0, 0, -0.04)), (1.1, 1.1, 0.8), sub=1, jitter=0.2, seed=90 + i * 2 + k)
    # Small round-crowned trees at the sides, standing on the mound.
    for i, (deg, dist, zb, h, r) in enumerate([(-78, 1.3, 0.4, 0.85, 0.27), (-104, 1.42, 0.3, 0.6, 0.22),
                                              (80, 1.32, 0.4, 0.75, 0.25), (106, 1.44, 0.28, 0.55, 0.21),
                                              (180, 1.3, 0.35, 0.6, 0.22)]):
        a = math.radians(deg)
        base = Vector((math.sin(a) * dist, -math.cos(a) * dist * SY, zb))
        top = base + Vector((math.sin(a) * 0.08, -math.cos(a) * 0.08, h))
        limb("root_dark", base, top, 0.06, 0.035, v=5)
        blob("crown_dark", r * 0.9, top + Vector((0, 0, -0.03)), (1.15, 1.15, 0.7), sub=1, jitter=0.12, seed=50 + i)
        blob("crown", r, top + Vector((0, 0, 0.12)), (1.1, 1.1, 0.8), sub=1, jitter=0.12, seed=60 + i)


def bust():
    """Slim pale torso, the sash, and arms held clear of the body: hands end at 0.55 H, off the robe."""
    lathe("pale", [(WAIST - 0.05, 0.29), (2.3, 0.26), (2.5, 0.31), (2.66, 0.37), (2.76, 0.44), (2.84, 0.36), (2.92, 0.16)], 10, 0.62)
    lathe("team", [(WAIST - 0.05, 0.36), (2.18, 0.335), (2.31, 0.31)], 12, 0.72)
    for s in (-1, 1):
        sh = Vector((s * 0.575, 0.0, 2.76))
        el = Vector((s * 0.76, 0.02, 2.36))
        wr = Vector((s * 0.85, -0.08, 2.08))
        ARMS.append(blob("pale", 0.125, sh, (1, 1, 1), sub=1))
        ARMS.append(limb("pale", sh, el, 0.105, 0.085))
        ARMS.append(limb("shade", el, wr, 0.085, 0.06))
        ARMS.append(blob("pale", 0.075, wr + Vector((s * 0.01, -0.02, -0.07)), (0.8, 0.7, 1.45), sub=1))


def hood():
    """A soft pointed hood over a smooth blank face, draped on the shoulders and falling down the back."""
    def warp(p, a):
        back = max(0.0, -math.cos(a))  # 1 behind
        if p.z < 3.0:
            p.z -= back * (3.0 - p.z) * 2.6  # the drape hangs to mid-back
            p.y += back * 0.1
        return p
    lathe("pale", [(2.8, 0.36), (2.88, 0.33), (2.98, 0.26), (3.08, 0.235), (3.22, 0.245), (3.36, 0.2), (3.45, 0.11), (3.5, 0.02)],
          10, 0.95, warp=warp)
    blob("deep", 0.2, (0, -0.12, 3.22), (0.84, 0.72, 1.2), sub=2)   # the hood's inside, round the face
    blob("light", 0.2, (0, -0.19, 3.215), (0.66, 0.5, 1.0), sub=2)  # the face
    blob("shade", 0.2, (0, -0.13, 2.93), (1.15, 0.8, 0.5), sub=1)   # the cowl at the neck


robe()
forest()
bust()
hood()

# The rig's cut (godrig arms): nothing of the body past BODY_MAX_X above the waist, nothing of the arms inside ARM_MIN_X.
arm_min = min(abs((o.matrix_world @ v.co).x) for o in ARMS for v in o.data.vertices)
arm_low = min((o.matrix_world @ v.co).z for o in ARMS for v in o.data.vertices)
body_max = max(abs(v.co.x) for o in PARTS if o not in ARMS for v in o.data.vertices if v.co.z > WAIST + 0.05)
print(f"GAIA arms from |x| {arm_min:.3f}, body to |x| {body_max:.3f} above the waist, hands down to z {arm_low:.3f}")
assert arm_min >= ARM_MIN_X and body_max <= BODY_MAX_X, "arms and body overlap in x: the rig could not separate them"

# One mesh, feet at 0, centred, exactly H high.
bpy.ops.object.select_all(action="DESELECT")
for o in PARTS:
    o.select_set(True)
bpy.context.view_layer.objects.active = PARTS[0]
bpy.ops.object.join()
gaia = bpy.context.active_object
gaia.name = "gaia"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for v in gaia.data.vertices:
    v.co.z = max(v.co.z, 0.0)  # the lowest lumps sit flat on the ground
zs = [v.co.z for v in gaia.data.vertices]
s = H / (max(zs) - min(zs))
z0 = min(zs)
for v in gaia.data.vertices:
    v.co.z = (v.co.z - z0) * s
    v.co.x *= s
    v.co.y *= s
xs = [v.co.x for v in gaia.data.vertices]
tris = sum(len(p.vertices) - 2 for p in gaia.data.polygons)
print(f"GAIA {tris} triangles, {H} high (scale {s:.4f}), {max(xs) - min(xs):.2f} wide")
assert tris < 8000 and abs(s - 1) < 0.01

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
gaia.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_image_format="JPEG", export_jpeg_quality=88)
print(f"GAIA {os.path.getsize(OUT) / 1024:.0f} KB {OUT}")


# ------------------------------------------------------------------ review shots from the game camera
def shots(directory):
    os.makedirs(directory, exist_ok=True)
    # As on the board: the sash red (the exported GLB keeps the team blue).
    px = np.empty(TW * TH * 4, dtype=np.float32)
    IMG.pixels.foreach_get(px)
    px = px.reshape(TH, TW, 4)
    i = NAMES.index("team")
    px[ROBE_ROWS:, i * SW:(i + 1) * SW, :3] = rgb(0xB82A2A)
    IMG.pixels.foreach_set(px.ravel())
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1200, 1200
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.35, 0.33, 0.28, 1)
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), 0, math.radians(-35))
    sc.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=30)
    ground = bpy.context.active_object
    gm = bpy.data.materials.new("ground")
    gm.diffuse_color = (0.25, 0.2, 0.1, 1)
    ground.data.materials.append(gm)
    cd = bpy.data.cameras.new("cam")
    cd.type = "ORTHO"
    cam = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam

    def shoot(name, yaw_deg, centre, size, pitch_deg=35, res=1200):
        pitch = math.radians(pitch_deg)
        yaw = math.radians(yaw_deg)
        d = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
        cam.location = Vector(centre) + d * 20
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        cd.ortho_scale = size
        sc.render.resolution_x = sc.render.resolution_y = res
        sc.render.filepath = os.path.join(directory, name)
        bpy.ops.render.render(write_still=True)

    c = (0, 0, H * 0.5)
    shoot("gaia-face-droit.png", 0, c, H * 1.2, pitch_deg=2)
    shoot("gaia-face.png", 0, c, H * 1.5)
    shoot("gaia-profil.png", 90, c, H * 1.5)
    shoot("gaia-dos.png", 180, c, H * 1.5)
    shoot("gaia-jeu.png", -45, c, H * 1.5)
    shoot("gaia-jeu-80px.png", -45, c, H * 1.5, res=120)  # the size of a unit on screen
    thor = "public/models/thor-meshy.glb"
    if os.path.exists(thor):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=thor)
        for o in set(bpy.data.objects) - before:
            if o.parent is None:
                o.location.x += 2.9
        shoot("gaia-echelle-thor.png", 0, (1.45, 0, 2.05), 7.2)


if SHOTS:
    shots(SHOTS)
