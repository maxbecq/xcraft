"""The ruins in the violet gardens' forest (public/models/ruines.glb; the user, 25/12: « quelques ruines de pierre ou totems de
pierre, en mode Sci-Fi inspiration précolombienne »), painted and baked as the forest is (plantes_base.py), its front towards -y.
  jun_ruine  a stepped pyramid gone to ruin, a great broken calendar disc standing on it, a leaning totem of faces beside it;
             their carvings still lit. 2.9 high at most: under the ground units walk on, as the forest (jungle.py).
blender -b -P tools/blender/ruines.py -- OUT.glb [PREVIEW.png]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantes_base import *

out, *rest = sys.argv[sys.argv.index('--') + 1:]
kinds(('wall', 'fret', 'top', 'face', 'side', 'disc', 'creeper'))
P, f = {}, Form()
STONE = ((0.035, 0.03, 0.07), (0.15, 0.145, 0.24), (0.36, 0.36, 0.48), (0.66, 0.67, 0.76))
g, h = rough(5, 10, 1), rough(16, 32, 5)


def soft(a, n=1):
    for _ in range(n):
        for k in (0, 1):
            a = (np.roll(a, 1, k) + 2 * a + np.roll(a, -1, k)) / 4
    return a


def drawn(rows, chars, across=1, up=1):
    """Where a pattern's cells (its top row first) hold one of `chars`, over the whole strip, its edges worn."""
    a = np.array([[c in chars for c in r] for r in rows[::-1]], float)
    u, v = U + (h - 0.5) * 0.02, V + (g - 0.5) * 0.012
    return soft(a[(np.clip(v, 0, 0.9999) * up * len(a)).astype(int) % len(a), (np.clip(u, 0, 0.9999) * across * a.shape[1]).astype(int) % a.shape[1]], 2)


def carved(cut, lit=None, along=False, tone=0.0):
    """Stone with `cut` sunk in it, its upper edges in shadow and its lower ones catching the light, `lit` glowing at the bottom."""
    lean = soft(cut, 2)
    lean = (np.roll(lean, -4, 1 if along else 0) - np.roll(lean, 4, 1 if along else 0))
    a = ramp(0.60 + tone + 0.26 * (g - 0.5) + 0.20 * (h - 0.5) - 0.36 * cut - 0.24 * lean, *STONE)
    a = over(a, (0.10, 0.22, 0.24), 0.45 * step(0.60, 0.74, rough(6, 11, 31))) # lichen
    if lit is not None:
        lit = lit * step(0.30, 0.42, rough(3, 5, 23)) # dead here and there
        a = over(a, (0.05, 0.42, 0.55), np.clip(soft(lit, 24) * 0.6, 0, 0.35))
        a = over(a, (0.22, 0.98, 0.98), np.clip(soft(lit, 2) * 1.1, 0, 1))
    return a


def courses(many, long, seed):
    """Joints of a wall lying along V: `many` courses of about `long` blocks."""
    r = np.minimum((U * many).astype(int), many - 1)
    x = V * long + 0.5 * (r % 2) + 0.35 * np.sin(np.floor(V * long + 0.5 * (r % 2)) * 7 + r * 3 + seed) * 0.4
    near = np.minimum(np.abs(x % 1 - 0.5) * -1 + 0.5, np.minimum(U * many % 1, 1 - U * many % 1) * long / many * 0.14)
    return step(0.07, 0.02, near + (h - 0.5) * 0.05), np.sin(np.floor(x) * 12.9 + r * 78.2) * 0.5


joint, own = courses(2, 13, 1)
P['wall'] = carved(joint, None, True, own * 0.10)
FRET = ("..............", ".########.....", ".#......#.....", ".#.####.#...##", ".#.#..#.#..##.", ".#.#....#.##..", ".#.######.#...", ".#........#...", ".##########...", "..............")
turned = [''.join(r[k] for r in FRET[::-1]) for k in range(len(FRET[0]))]
P['fret'] = carved(np.maximum(drawn(turned, '#', 1, 7), step(0.03, 0.0, U) + step(0.97, 1.0, U)), drawn(turned, '#', 1, 7) * step(0.48, 0.60, rough(2, 6, 77)), True, 0.06)
slab, tint = courses(3, 6, 4)
P['top'] = over(carved(slab, None, False, 0.10 + tint * 0.06), (0.13, 0.10, 0.22), 0.5 * step(0.50, 0.66, rough(4, 7, 41)))
P['top'] = over(P['top'], (0.07, 0.24, 0.26), 0.75 * step(0.60, 0.68, rough(6, 11, 43) + 0.10 * (h - 0.5)))
UP = Vector((0, 0, 1))
half = ("++++++++", "+#++#++#", "+#++#++#", "+#++#++#", "++++++++", "########", "++++++++", "++++++++", "+######+", "+#oooo#+", "+#oooo#+", "+######+", "++++++++", "++++++#+", "+++++##+", "++++++++", "+#######", "+#+##+##", "+#+##+##", "+#######", "++++++++", "o#oo#oo#", "++++++++")
FACE = [r + r[::-1] for r in half]
P['face'] = carved(drawn(FACE, '#o'), drawn(FACE, 'o'), tone=0.05)
SIDE = ("+++++++++", "+#######+", "+#+++++#+", "+#+ooo+#+", "+#+o+o+#+", "+#+o+o+#+", "+#+o+ooo+", "+#+o+++++", "+#+o+####", "+#+o+#+++", "+#+++#+##", "+#####+#+", "+++++++#+", "+########", "+++++++++")
P['side'] = carved(drawn(SIDE, '#o'), drawn(SIDE, 'o'))
# The disc, from its middle (V 0) to its rim: a lit eye, rays, a ring of steps, blocks round the rim
rays = step(0.05, 0.0, np.abs(U - 0.5) - 0.36 * step(0.46, 0.20, V)) * (V > 0.20) * (V < 0.47)
ring = lambda a, w=0.016: step(w, w * 0.5, np.abs(V - a))
teeth = (V > 0.55) * (V < 0.55 + 0.05 * np.ceil((0.5 - np.abs(U - 0.5)) * 6)).astype(float)
rim = (V > 0.80) * (V < 0.93) * step(0.12, 0.09, np.abs((U * 2) % 1 - 0.5) - 0.18)
P['disc'] = carved(np.clip(soft(np.maximum.reduce([rays, ring(0.17), ring(0.50), ring(0.76), ring(0.96), teeth, rim]), 2), 0, 1), np.clip(soft(np.maximum.reduce([(V < 0.10) * 1.0, ring(0.50, 0.013), ring(0.76, 0.013), teeth * (np.abs(U - 0.5) < 0.17)]), 1), 0, 1), tone=0.10)
rib = step(0.06, 0.02, np.abs(U - 0.5))
P['creeper'] = over(ramp(0.25 + 0.3 * V + 0.35 * np.cos((V * 9 - np.abs(U - 0.5) * 2) * 6.283) * 0.3 + 0.3 * (h - 0.5), (0.01, 0.06, 0.09), (0.04, 0.24, 0.27), (0.2, 0.55, 0.48), (0.6, 0.88, 0.7)), (0.3, 0.2, 0.5), 0.7 * rib)


def lay(rows, kind, out, around=False, **k):
    """A sheet seen from the side `out` points to: the bake sees nothing from behind."""
    i = len(rows) // 2 - 1 if len(rows) > 2 else 0
    a, b, c = rows[i][0], rows[i][1], rows[i + 1][0]
    if (b - a).cross(c - a).dot(out) < 0:
        rows = rows[::-1] if kind in ('wall', 'fret') and not around else [r[::-1] for r in rows]
    f.grid(rows, kind, around, **k)


def block(x, y, z0, z1, a, b, turn=0.0, slope=0.1, sides='wall', front=None, top='top', chip=0.05, cuts=5, tilt=(0, 0), fallen=None):
    """A course of stone 2a by 2b, its edges chipped; `fallen`: a corner (0 to 3) that has come down."""
    c, s = math.cos(turn), math.sin(turn)
    def at(px, py, pz):
        pz += px * tilt[0] + py * tilt[1]
        return Vector((x + px * c - py * s, y + px * s + py * c, pz))
    ring = []
    for k, ((ax, ay), (bx, by)) in enumerate(zip(((-1, -1), (1, -1), (1, 1), (-1, 1)), ((1, -1), (1, 1), (-1, 1), (-1, -1)))):
        for i in range(cuts):
            t = i / cuts
            px, py = (ax + (bx - ax) * t) * a, (ay + (by - ay) * t) * b
            gone = 0 if fallen is None else max(0, 1 - math.hypot(px - (-1, 1, 1, -1)[fallen] * a, py - (-1, -1, 1, 1)[fallen] * b) / (0.8 * min(a, b)))
            d = R.uniform(0, chip) * (2.2 if i == 0 else 1) + gone * (z1 - z0) * 0.8
            q = 1 - slope * (z1 - z0) / min(a, b) - R.uniform(0, chip) * 0.4 - gone * 0.25
            ring.append((at(px, py, z0), at(px * q, py * q, z1 - d)))
    ring.append(ring[0])
    away = lambda k: Vector((c * (0, 1, 0, -1)[k] - s * (-1, 0, 1, 0)[k], s * (0, 1, 0, -1)[k] + c * (-1, 0, 1, 0)[k], 0))
    for k in range(4):
        kind = front if front and k == 0 else sides
        rows = ring[k * cuts:(k + 1) * cuts + 1]
        if kind in ('face', 'side'): # upright: its foot first
            lay([[p for p, _ in rows], [q for _, q in rows]], kind, away(k))
        else:
            lay([list(r) for r in rows], kind, away(k))
    rim = [q for _, q in ring[:-1]]
    mid = sum(rim, Vector()) / len(rim)
    # Its top laid as one sheet, side to side.
    n = cuts
    left, right = [rim[0]] + rim[:-n - 1:-1], rim[n:2 * n + 1]
    lay([[l.lerp(r_, t) for t in (0, 0.33, 0.67, 1)] for l, r_ in zip(left, right)], top, UP)


# The pyramid, its frets round its first two courses, a corner of it come down
block(0, 0, -0.1, 0.34, 1.62, 1.50, chip=0.05, fallen=1)
block(0, 0, 0.30, 0.62, 1.50, 1.38, slope=0.02, sides='fret', chip=0.05, fallen=1)
block(0, 0.05, 0.56, 0.98, 1.14, 1.02, chip=0.05, fallen=1)
block(0, 0.05, 0.94, 1.20, 1.04, 0.92, slope=0.02, sides='fret', chip=0.04)
block(0, 0.12, 1.14, 1.52, 0.74, 0.60, chip=0.05, fallen=3)
# Its stairs, between two ramps
steps, y0, y1, top = 9, -2.05, -0.42, 1.50
edge = lambda y, z: [Vector((q * 0.42, y + R.uniform(-0.015, 0.015), z - R.uniform(0, 0.03))) for q in (-1, -0.3, 0.4, 1)]
deep, tall = (y1 - y0) / steps, top / steps
nose = [edge(y0 + deep * i, tall * (i + 1)) for i in range(steps)]
for i, e in enumerate(nose):
    lay([[p + Vector((0, 0.03, -tall - 0.03)) for p in e], e], 'top', Vector((0, -1, 0)), v0=0.1 * i, v1=0.1 * i + 0.05)
    lay([e, [p + Vector((0, deep + 0.03, 0)) for p in e]], 'top', UP, v0=0.1 * i, v1=0.1 * i + 0.1)
for s in (-1, 1):
    a, b = 0.40 * s, 0.58 * s
    line = [(y0 - 0.12, -0.1, 0.24), (y0 + 0.10, -0.1, 0.38), (y0 + 0.85, 0.3, 1.06), (y1, 1.1, top + 0.14)]
    lay([[Vector((b, y, lo)), Vector((b, y, hi))] for y, lo, hi in line], 'wall', Vector((s, 0, 0)))
    lay([[Vector((a, y, lo)), Vector((a, y, hi))] for y, lo, hi in line], 'wall', Vector((-s, 0, 0)))
    lay([[Vector((a, y, hi)), Vector((b, y, hi))] for y, lo, hi in line], 'top', UP)
    lay([[Vector((a, y0 - 0.12, -0.1)), Vector((b, y0 - 0.12, -0.1))], [Vector((a, y0 - 0.12, 0.24)), Vector((b, y0 - 0.12, 0.24))]], 'side', Vector((0, -1, 0)))
# The disc, a piece out of its rim, leaning back a little
n, r, thick, c = 24, 0.74, 0.17, Vector((0.0, 0.06, 2.10))
back = Vector((0, math.cos(0.12), -math.sin(0.12)))
upright = Vector((0, math.sin(0.12), math.cos(0.12)))
gone = {3: 0.80, 4: 0.60, 5: 0.66, 6: 0.88, 15: 0.94, 20: 0.93}
round_ = lambda q, d, cut=True: [c + (Vector((1, 0, 0)) * math.cos(a) + upright * math.sin(a)) * r * (min(q, gone.get(k, 1)) if cut else q) + back * d for k, a in ((k, 2 * math.pi * k / n) for k in range(n))]
lay([round_(q, -thick / 2 + (0.03 if q > 0.97 else 0)) for q in (0.01, 0.2, 0.5, 0.75, 1.0)], 'disc', -back, True, laps=6)
lay([round_(1.0, -thick / 2 + 0.03), round_(1.03, 0), round_(1.0, thick / 2)], 'wall', Vector((1, 0, 0)), True, laps=3)
lay([round_(1.0, thick / 2), round_(0.01, thick / 2)], 'top', back, True, laps=2)
block(-0.60, 0.10, 1.46, 1.95, 0.16, 0.22, chip=0.03, cuts=2)
block(0.60, 0.10, 1.46, 1.78, 0.16, 0.22, chip=0.04, cuts=2)
# The totem: faces one on the other, a winged brow between them, leaning
first = len(f.v)
for z0, z1, a in ((-0.15, 1.30, 0.44), (1.48, 2.42, 0.35)):
    block(0, 0, z0, z1, a, a * 0.8, slope=0.02, sides='side', front='face', chip=0.03, cuts=2)
for z, a, d in ((1.28, 0.54, 0.22), (2.40, 0.44, 0.16)):
    block(0, 0, z, z + d, a, a * 0.72, slope=-0.12, sides='fret', chip=0.04, cuts=3)
block(0, 0.05, 2.54, 2.80, 0.20, 0.16, slope=0.15, sides='side', chip=0.03, cuts=2)
turn, lean = 0.22, Vector((0.10, -0.03, 1)).normalized()
q = Vector((0, 0, 1)).rotation_difference(lean)
for k in range(first, len(f.v)):
    p = f.v[k]
    p = Vector((p.x * math.cos(turn) - p.y * math.sin(turn), p.x * math.sin(turn) + p.y * math.cos(turn), p.z))
    f.v[k] = q @ p + Vector((-1.95, -1.0, 0))
# What has fallen
for x, y, z, a, b, d, t in ((1.55, -1.75, -0.05, 0.27, 0.20, 0.30, 0.5), (1.98, -1.15, -0.05, 0.20, 0.17, 0.24, 1.2), (1.18, -2.02, -0.05, 0.16, 0.13, 0.18, 2.0), (1.30, -1.15, 0.30, 0.20, 0.16, 0.22, 0.9), (-0.95, -1.95, -0.05, 0.18, 0.15, 0.20, 0.3)):
    block(x, y, z, z + d, a, b, turn=t, chip=0.05, cuts=2, tilt=(0.25, -0.18), sides='wall')
# Creepers down its courses
for x, y, z, a, long in ((-0.95, -1.40, 0.66, -1.57, 0.62), (-1.25, -1.36, 0.64, -1.57, 0.45), (0.85, -0.90, 1.22, -1.57, 0.85), (1.52, 0.3, 0.64, 0, 0.6), (1.06, 0.45, 1.22, 0, 0.7), (1.54, 0.75, 0.64, 0, 0.45), (-0.62, -0.88, 1.22, -1.57, 0.55), (0.52, -0.02, 2.62, -1.57, 0.6)):
    d, e = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    o = Vector((x, y, z))
    lay([[o + d * q_ - Vector((0, 0, dz * long)) + e * (w * s + 0.05 * math.sin(dz * 5 + x)) for s in (-1, 0, 1)] for q_, dz, w in ((-0.22, 0.0, 0.03), (0.02, -0.02, 0.13), (0.10, 0.25, 0.15), (0.11, 0.6, 0.11), (0.09, 1.0, 0.01))], 'creeper', d + UP * 0.2)
low = max(p.z for p in f.v)
print('HIGH', round(low, 2))
assert low <= 2.95
objs = bake(P, {'jun_ruine': f}, out, 'ruines', 768, 1.65)

if rest: # a look from the game's camera, its front turned to it
    ob = objs[0]
    p = math.radians(35)
    view = Vector((0, -math.cos(p), math.sin(p)))
    bpy.ops.mesh.primitive_plane_add(size=60)
    m = bpy.data.materials.new('g'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.03, 0.03, 0.07, 1)
    bpy.context.object.data.materials.append(m)
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3; s.rotation_euler = Vector((-24, 7, 40)).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(s)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 5.6
    cam.location = view * 20 + Vector((-0.1, 0, 1.0)); cam.rotation_euler = view.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1000, 820; sc.cycles.samples = 24; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = os.path.abspath(rest[0]); bpy.ops.render.render(write_still=True)
