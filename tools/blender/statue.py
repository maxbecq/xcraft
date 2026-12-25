"""The two stone figures in the violet gardens' forest (public/models/statue.glb; the user, 25/12: « Statues plus simples, pas aux
mêmes endroits que le temple », then two pictures from comics for the spirit of them), all in broad planes, half of each in a hard
shadow, painted, and no light in them:
  jun_statue   a great long head, bare, sunk to its chin in the ground and leaning, its eyes pale
  jun_colosse  a squat figure of night blue stone standing on two steps, its fists on its chest, a disc at its shoulder
A file of their own, so that the temple's (ruines.py) stays as it is. Their front towards -y, 2.95 high at most.
blender -b -P tools/blender/statue.py -- OUT.glb"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantes_base import *

out = sys.argv[sys.argv.index('--') + 1]
kinds(('skull', 'face', 'lit', 'dark', 'eye', 'lip', 'creeper', 'blue', 'night', 'half', 'visage', 'crown', 'fist', 'disc', 'fret'))
f = Form()

# ---- the head, before it leans: x to the right as one faces it, y away, z up from its chin ----
# (Every sheet foot first and left to right as seen from outside; each plane its own sheet, so that its edges stay hard.)
# height, front's half width, front's y, side's half width at its middle, back's half width, back's y
FACE = [(0.00, 0.30, -0.60, 0.42, 0.32, 0.42), (0.45, 0.40, -0.61, 0.53, 0.42, 0.50), (0.85, 0.47, -0.59, 0.60, 0.48, 0.55), (1.20, 0.52, -0.57, 0.65, 0.52, 0.60), (1.50, 0.54, -0.47, 0.68, 0.54, 0.62), (1.78, 0.54, -0.46, 0.70, 0.55, 0.62)]
SKULL = [(1.80, 0.60, -0.71, 0.71, 0.55, 0.62), (2.28, 0.57, -0.65, 0.69, 0.53, 0.58), (2.68, 0.47, -0.51, 0.59, 0.44, 0.46), (2.96, 0.31, -0.29, 0.40, 0.28, 0.28), (3.08, 0.15, -0.08, 0.19, 0.12, 0.10)]


def front(levels, across, bulge):
    return [[Vector((w * s, y - bulge * (1 - s * s), z)) for s in across] for z, w, y, *_ in levels]


f.grid(front(FACE, (-1, -0.4, 0.4, 1), 0.03), 'face')
f.grid(front(SKULL, (-1, -0.5, 0, 0.5, 1), 0.05), 'skull')
f.grid([[Vector((0.60 * s, -0.71 - 0.05 * (1 - s * s), 1.80)) for s in (1, 0, -1)], [Vector((0.54 * s, -0.44, 1.78)) for s in (1, 0, -1)]][::-1], 'dark') # under its brow
for s, kind in ((-1, 'lit'), (1, 'dark')):
    side = [[Vector((w * s, y, z)), Vector((m * s, 0.0, z)), Vector((b * s, back, z))][::s] for z, w, y, m, b, back in FACE + SKULL]
    f.grid(side, kind)
f.grid([[Vector((b * s, back, z)) for s in (1, 0, -1)] for z, _, _, _, b, back in FACE + SKULL], 'dark')
_, w, y, m, b, back = SKULL[-1]
f.grid([[Vector((q * s, r - 0.05 * lean * (1 - s * s), 3.08 + up * (1 - s * s))) for s in (-1, -0.5, 0, 0.5, 1)] for q, r, lean, up in ((w, y, 1, 0), (m, 0.0, 0, 0.045), (b, back, 0, 0))], 'skull', v0=0.97) # closed in a dome
# Its nose, a long prism from under the brow: (height, bridge's half width and y, foot's half width and y)
nose = [(0.98, 0.155, -0.98, 0.20, -0.55), (1.45, 0.10, -0.84, 0.14, -0.44), (1.82, 0.075, -0.70, 0.10, -0.44)]
f.grid([[Vector((q * s, y, z)) for s in (-1, 1)] for z, q, y, _, _ in nose], 'lit')
f.grid([[Vector((-e, d, z)), Vector((-q, y, z))] for z, q, y, e, d in nose], 'lit')
f.grid([[Vector((q, y, z)), Vector((e, d, z))] for z, q, y, e, d in nose], 'dark')
z, q, y, e, d = nose[0]
f.grid([[Vector((-e, d, z)), Vector((e, d, z))], [Vector((-q, y, z)), Vector((q, y, z))]], 'dark')
# Its eyes, half shut under heavy lids, their outer corners a little lower
for s in (-1, 1):
    rows = []
    for up, y in ((-0.12, -0.44), (-0.05, -0.565), (0.03, -0.585), (0.15, -0.42)):
        rows.append([Vector((0.345 * s + 0.19 * t, y + 0.06 * t * t, 1.45 - 0.035 * t * s + up * (1 - t * t))) for t in (-1, -0.5, 0, 0.5, 1)])
    f.grid(rows, 'eye')
# Its mouth, one mass cut out of the face: the upper lip thin, the lower one heavy, both running into the turned down corners
mouth = [(0.27, 0.22, -0.59), (0.41, 0.31, -0.74), (0.56, 0.33, -0.76), (0.625, 0.33, -0.67), (0.70, 0.32, -0.74), (0.84, 0.20, -0.59)]
f.grid([[Vector(((w + (0.33 - w) * t * t) * t, -0.58 + (y + 0.58) * (1 - 0.95 * t * t), 0.53 + (z - 0.53) * (1 - 0.88 * t * t))) for t in (-1, -0.6, 0, 0.6, 1)] for z, w, y in mouth], 'lip')
# Its ears, two slabs
for s, kind in ((-1, 'lit'), (1, 'dark')):
    a, b, y0, y1, z0, z1 = 0.60 * s, 0.755 * s, -0.07, 0.15, 1.22, 1.94
    f.grid([[Vector((b * 0.96, y0 + 0.05, z0)), Vector((b * 0.96, y1, z0))][::s], [Vector((b, y0, z1)), Vector((b, y1, z1))][::s]], kind)
    f.grid([[Vector((a, y0 + 0.05, z0)), Vector((b * 0.96, y0 + 0.05, z0))][::s], [Vector((a, y0, z1)), Vector((b, y0, z1))][::s]], kind)
    f.grid([[Vector((a, y0, z1)), Vector((b, y0, z1))][::s], [Vector((a, y1, z1 + 0.05)), Vector((b, y1, z1 + 0.05))][::s]], 'lit')
# Leaning back and aside, its face turned from its shadow, its chin in the ground
turn, back, aside = (math.radians(a) for a in (-20, 20, 6))
for i, p in enumerate(f.v):
    x, y, z = p
    y, z = y * math.cos(back) + z * math.sin(back), z * math.cos(back) - y * math.sin(back)
    x, z = x * math.cos(aside) + z * math.sin(aside), z * math.cos(aside) - x * math.sin(aside)
    f.v[i] = Vector((x * math.cos(turn) - y * math.sin(turn) - 0.25, x * math.sin(turn) + y * math.cos(turn) - 0.30, z - 0.24))
assert max(p.z for p in f.v) <= 2.95
# ---- end of the head ----



def creepers(f, *many):
    for x, y, z, a, long in many:
        d, e = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        o = Vector((x, y, z))
        f.grid([[o + d * q - Vector((0, 0, down * long)) + e * (w * s + 0.05 * math.sin(down * 5 + x)) for s in (-1, 0, 1)] for q, down, w in ((0.09, 1.0, 0.01), (0.11, 0.6, 0.11), (0.10, 0.25, 0.15), (0.02, -0.02, 0.13), (-0.22, 0.0, 0.03))], 'creeper')


creepers(f, (0.72, -0.30, 1.05, -0.9, 0.95), (-0.72, -0.70, 0.62, -2.0, 0.60)) # on its dark side and at its foot
head, f = f, Form()


# ---- the standing one ----
def mass(levels, at=0.0, front='half', left='blue', right='night', bulge=0.0, across=(-1, 1), top='blue'):
    """A block of stone through (height, half width, front's y, back's y), `at` its middle."""
    f.grid([[Vector((at + w * s, y - bulge * (1 - s * s), z)) for s in across] for z, w, y, _ in levels], front)
    f.grid([[Vector((at - w, back, z)), Vector((at - w, y, z))] for z, w, y, back in levels], left)
    f.grid([[Vector((at + w, y, z)), Vector((at + w, back, z))] for z, w, y, back in levels], right)
    f.grid([[Vector((at + w, back, z)), Vector((at - w, back, z))] for z, w, _, back in levels], 'night')
    z, w, y, back = levels[-1]
    f.grid([[Vector((at + w * s, y - bulge * (1 - s * s), z)) for s in across], [Vector((at + w * s, back, z)) for s in across]], top)


three, five = (-1, 0, 1), (-1, -0.6, 0, 0.6, 1)
mass([(-0.15, 0.86, -0.80, 0.66), (0.14, 0.83, -0.77, 0.64)], front='fret', left='fret') # its two steps
mass([(0.12, 0.67, -0.61, 0.50), (0.32, 0.64, -0.58, 0.48)], front='fret', left='fret')
stands = len(f.v)
mass([(0.28, 0.43, -0.30, 0.30), (0.98, 0.47, -0.33, 0.32)], bulge=0.12, across=five) # its long skirt, its chest over it
mass([(0.94, 0.51, -0.35, 0.34), (1.42, 0.60, -0.37, 0.36), (1.68, 0.44, -0.27, 0.30)], bulge=0.12, across=five)
mass([(1.58, 0.27, -0.38, 0.26), (1.78, 0.38, -0.44, 0.30), (2.30, 0.40, -0.42, 0.30)], front='visage', bulge=0.13, across=five)
mass([(2.26, 0.44, -0.47, 0.34), (2.38, 0.42, -0.45, 0.34), (2.53, 0.47, -0.45, 0.37), (2.67, 0.56, -0.47, 0.42), (2.74, 0.50, -0.42, 0.37)], front='crown', bulge=0.12, across=five) # its crown, a little flared
mass([(1.86, 0.080, -0.72, -0.50), (2.27, 0.048, -0.59, -0.50)], front='blue') # its nose
for s, side in ((-1, 'blue'), (1, 'night')):
    mass([(1.50, 0.09, -0.24, -0.04), (1.72, 0.09, -0.24, -0.02), (2.14, 0.05, -0.19, 0.02)], 0.445 * s, side, top=side) # its ears, drawn down by their weights
    f.tube([Vector((0.42 * s, 0.0, 1.58)), Vector((0.66 * s, -0.04, 1.42)), Vector((0.70 * s, -0.20, 1.05)), Vector((0.24 * s, -0.47, 1.24))], [0.10, 0.17, 0.15, 0.11], side, 5)
    mass([(1.09, 0.09, -0.46, -0.30), (1.17, 0.145, -0.54, -0.30), (1.33, 0.150, -0.55, -0.30), (1.43, 0.10, -0.46, -0.30)], 0.17 * s, 'fist', bulge=0.06, across=three) # its fists, sunk in its chest
# The disc at its shoulder, on its lit side
o, d = Vector((-0.70, -0.24, 1.40)), Vector((-0.42, -0.86, 0.30)).normalized()
x = Vector((0, 0, 1)).cross(d).normalized()
y = d.cross(x)
ring = lambda q, out: [o + d * out + (x * math.cos(a) + y * math.sin(a)) * q for a in (2 * math.pi * k / 12 for k in range(12))]
f.grid([ring(0.01, -0.12), ring(0.31, -0.12), ring(0.33, 0.03)], 'blue', True)
f.grid([ring(0.33, 0.03), ring(0.19, 0.07), ring(0.01, 0.09)], 'disc', True)
turn, back, aside = (math.radians(a) for a in (-16, 11, 4))
for i, p in enumerate(f.v):
    x, y, z = p
    if i >= stands: # leaning back on its steps, its face to the sky
        y, z = y * math.cos(back) + (z - 0.3) * math.sin(back), 0.3 + (z - 0.3) * math.cos(back) - y * math.sin(back)
    x, z = x * math.cos(aside) + z * math.sin(aside), z * math.cos(aside) - x * math.sin(aside)
    f.v[i] = Vector((x * math.cos(turn) - y * math.sin(turn) - 0.05, x * math.sin(turn) + y * math.cos(turn) - 0.1, z - 0.05))
assert max(p.z for p in f.v) <= 2.95
# ---- end of the standing one ----
creepers(f, (0.50, -0.68, 0.36, -1.4, 0.45))
colossus = f

# ---- its paint, drawn in the head's own measures: X across a sheet (-1 to 1), Z the height a strip's V stands for ----
P = {}
g, h = rough(5, 10, 1), rough(16, 32, 5)
X, level = U * 2 - 1, lambda levels: np.interp(V, np.linspace(0, 1, len(levels)), [q[0] for q in levels])
wear = (h - 0.5) * 0.10
# (Its blue never far over its red: the game lights up what is (decor.ts, inTheShade).)
LIGHT = (0.07, 0.10, 0.09), (0.21, 0.27, 0.23), (0.37, 0.45, 0.38), (0.58, 0.65, 0.57)
DARK = (0.012, 0.016, 0.028), (0.045, 0.058, 0.075), (0.09, 0.11, 0.125), (0.17, 0.20, 0.215)
lit = ramp(0.50 + 0.34 * (g - 0.5) + 0.20 * (h - 0.5), *LIGHT)
dark = ramp(0.45 + 0.45 * (g - 0.5) + 0.25 * (h - 0.5), *DARK)
MOSS = (0.10, 0.20, 0.15)


def shaded(how, base=None):
    """The lit stone, in full shadow where `how` is 1: a hard edge."""
    how = np.clip(how, 0, 1)[..., None]
    return (lit if base is None else base) * (1 - how) + dark * how


def chips(a, many, seed):
    """A few flakes gone: a dark hollow, its lower lip catching the light."""
    s = spots(many, 0.012, 0.035, seed, 0.7)
    a = over(a, (0.80, 0.84, 0.78), 0.35 * step(0.0, 0.3, np.roll(s, -5, 0)))
    return over(a, (0.07, 0.08, 0.09), 0.85 * step(0.0, 0.3, s))


Z = level(SKULL)
P['skull'] = over(chips(lit, 9, 71), (0.66, 0.73, 0.65), 0.55 * step(0.07, 0.02, V + wear * 0.3)) # its brow's worn edge
P['skull'] = shaded(step(-0.012, 0.012, X - 0.36 + 0.16 * (Z - 1.8) + wear), P['skull'])
Z = level(FACE)
across = np.abs(X)
cast = np.maximum.reduce([
    step(-0.012, 0.012, X - 0.68 + wear),                                                              # its far side
    step(1.60, 1.63, Z + wear * 0.4),                                                                  # under its brow
    step(0.90, 0.93, Z) * step(-0.012, 0.012, 0.32 + 0.12 * (Z - 0.95) - X + wear) * (X > 0),          # beside its nose
    step(0.87, 0.89, Z + 0.10 * across) * step(1.02, 1.00, Z) * step(0.36, 0.33, across),              # under it
    step(0.25, 0.28, Z + 0.10 * across ** 2) * step(0.42, 0.40, Z) * step(0.44, 0.40, across)])        # under its mouth
P['face'] = shaded(cast, chips(lit, 7, 83))
P['lit'] = chips(lit, 8, 97)
P['dark'] = over(dark, (0.21, 0.20, 0.27), 0.55 * step(0.80, 0.96, U + wear * 0.5)) # a little light come round its back edge
P['lip'] = shaded(np.maximum.reduce([step(0.19, 0.16, V + wear * 0.2), step(0.53, 0.56, V) * step(0.80, 0.77, V), step(-0.02, 0.02, X - 0.55 + wear)]))
# The eye: a lid below, the pale slit, a heavy lid above, a dark line where each meets it
P['eye'] = over(lit, (0.10, 0.12, 0.13), 0.75 * step(0.08, 0.02, np.minimum(V, 1 - V)))
P['eye'] = over(P['eye'], (0.05, 0.06, 0.07), step(0.30, 0.33, V) * step(0.74, 0.70, V))
P['eye'] = over(P['eye'], (0.90, 0.86, 0.66), step(0.35, 0.38, V) * step(0.66, 0.63, V) * step(0.97, 0.90, across))
for k in ('lit', 'dark', 'face'): # moss from the ground up, thin
    P[k] = over(P[k], MOSS, 0.7 * step(0.52, 0.66, rough(5, 9, 63) + 0.9 * (0.13 - V)) * step(0.34, 0.12, V))
P['creeper'] = over(ramp(0.25 + 0.3 * V + 0.10 * np.cos((V * 9 - across) * 6.283) + 0.3 * (h - 0.5), (0.03, 0.07, 0.07), (0.10, 0.22, 0.17), (0.26, 0.44, 0.32), (0.55, 0.72, 0.52)), (0.3, 0.2, 0.4), 0.7 * step(0.12, 0.04, across))
# The standing one's: night blue, its worn edges pale enough to stand out from the forest
BLUE = (0.05, 0.075, 0.16), (0.14, 0.20, 0.38), (0.27, 0.36, 0.59), (0.50, 0.60, 0.82)
NIGHT = (0.008, 0.012, 0.03), (0.028, 0.042, 0.095), (0.055, 0.08, 0.16), (0.12, 0.16, 0.28)
blue = ramp(0.50 + 0.32 * (g - 0.5) + 0.20 * (h - 0.5), *BLUE)
night = ramp(0.45 + 0.40 * (g - 0.5) + 0.25 * (h - 0.5), *NIGHT)
rim = step(0.075, 0.025, np.minimum.reduce([U, 1 - U, V, 1 - V]) + wear * 0.4)


def dusk(how, base):
    """The blue stone, in full shadow where `how` is 1."""
    how = np.clip(how, 0, 1)[..., None]
    return base * (1 - how) + night * how


edged = over(blue, (0.54, 0.63, 0.82), 0.65 * rim)
half = step(-0.02, 0.02, X - 0.34 + wear)
line = lambda d, w=0.02: step(w, w * 0.5, np.abs(d))
P['blue'], P['night'] = edged, over(night, (0.20, 0.25, 0.40), 0.6 * rim)
P['half'] = dusk(np.maximum(half, step(0.88, 0.92, V + wear * 0.3)), edged)
almond = lambda wide, tall, at: step(0.0, 0.15, 1 - ((across - 0.42) / wide) ** 2 - np.abs(V - at - 0.10 * (across - 0.42)) / tall)
P['visage'] = dusk(np.maximum.reduce([half, step(0.80, 0.83, V + wear * 0.3), step(0.13, 0.11, V + 0.05 * across)]), blue)
P['visage'] = over(P['visage'], (0.01, 0.015, 0.035), 0.95 * almond(0.33, 0.075, 0.67))
P['visage'] = over(P['visage'], (0.76, 0.76, 0.70), almond(0.27, 0.036, 0.655)) # its eyes, long and half shut under its brow
P['visage'] = over(P['visage'], (0.01, 0.015, 0.035), line(V - 0.32 + 0.32 * across ** 2, 0.03) * step(0.60, 0.55, across))
P['crown'] = dusk(np.maximum.reduce([half, line(V - 0.25, 0.03)]), edged) # (a band round it)
P['fist'] = dusk(np.maximum(line(((V - 0.2) * 5) % 1 - 0.5, 0.14) * step(0.25, 0.30, V) * step(0.80, 0.75, V), step(0.28, 0.22, V)), edged)
P['disc'] = dusk(np.maximum(line(V - 0.50, 0.05), step(0.80, 0.84, V)), over(blue, (0.54, 0.63, 0.82), 0.5 * step(0.10, 0.03, V)))
KEY = ("########", "........", ".######.", ".#....#.", ".#.##.#.", ".#..#.#.", ".####.#.", "......##") # a running key, cut in the steps
cut = np.array([[c == '#' for c in row] for row in KEY[::-1]], float)
cut = cut[np.minimum((np.clip((V - 0.14) / 0.72, 0, 0.999) * 8).astype(int), 7), (np.clip(U, 0, 0.9999) * 5 * 8).astype(int) % 8] * (V > 0.14) * (V < 0.86)
P['fret'] = dusk(0.85 * cut, edged)
for k in ('fret', 'half'): # moss from its foot up
    P[k] = over(P[k], MOSS, 0.7 * step(0.52, 0.66, rough(5, 9, 65) + 0.5 * (0.2 - V)) * step(0.5, 0.2, V))
bake(P, {'jun_statue': head, 'jun_colosse': colossus}, out, 'statue', 512, 1.5)
