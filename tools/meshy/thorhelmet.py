"""Thor David's helmet made anew in Blender (05/12): the user found the generated one (thor-david-e2) not straight where
it should be. Built from the board's views (xcraft-revues/dieux/canon-david/thor/chatgpt-fiche-david) out of flat
facets: a closed dome with a ridge down its front, a black visor in a flared Y, two wings of four thick feathers.
v3 (05/12, the user): fitted facet by facet to a Codex turnaround of the helmet alone by overlaying renders in a loop
(xcraft-revues/dieux/thor/david/casque-ref). v2 (05/12, the main session's review of v1: too big, a straight T, flat wings, paper-thin facets, a massive back):
sized and set by the brooches against the board, the visor flared, the wings in volume, a keel and a brow ridge, a
thin nape over a thinned neck.
It replaces the generated helmet on the game model, as made by tools/meshy/thordavid.py: the old helmet's faces (all
above the chin, the cape's aside) are deleted, the new one joined to the body (the rig moves it with the head) and
coloured from texels of the body's own texture (its gold, the visor's black), so the model keeps one material.
v9 (06/12, the user: closer to Codex's design): Codex's own dome, brow, T and cheeks, and the v8's feathers fitted
to the six reference views by a silhouette search (outline overlap and contour agreement), their blades narrower at the root.
v8 (06/12, the user chose it over a helmet written by Codex): the v7, its feathers' tips set where Codex measured them
on the six reference views (lower by 0.05 to 0.08, the top three further back, the lowest one in).
v7 (06/12, the user: redo the dome and the wings against Codex's views from above and below): a ridged dome, a prow
in front, the feathers straighter, tipped up and broader (flat from above, a fan), the underside open. v6.2 (06/12, against Codex views from above and below): the cheeks' outer corners set back (the face a prow from
above), the feathers tipped up. v6.1 (06/12, the user: a flat panel at the T's edge, the board's are diagonal): each cheek in facets meeting at a proud
point. v6 (05/12): curved feathers, four a wing, staggered (the front's fan back). v5 (05/12): the wings' blades each in the plane least edge-on from every side (one was a thin spike at 3/4), a narrower
low back, a rounder profile; an optional gold (r,g,b), looked for over the whole texture.
Usage: Blender -b --factory-startup -P thorhelmet.py -- in.glb out.glb [r,g,b]"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
args = sys.argv[sys.argv.index("--") + 1:]
METAL = next((a.split("=", 1)[1] for a in args if a.startswith("--metal=")), None)  # a steel finish (METALS), or the old flat gold
args = [a for a in args if not a.startswith("--metal=")]
src, dst = args[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
me = body.data

# Blender frame: z up, front -y. The helmet's place, read off the generated one: centred on x 0.11, y 0.20, its chin
# at 3.24; made a little higher and broader than it (the board's helmet, beside its brooches), the wings' tips at 4.1.
CX, Z0 = 0.105, 3.29  # the neck's middle; Z0 bounds the old helmet's search
cape = np.zeros(len(me.vertices)); me.attributes["_CAPE"].data.foreach_get("value", cape)

# Texels to colour it with: the generated helmet's gold (its faces above the brow) and its visor's black.
img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
uv = me.uv_layers["UVMap"].data
gold_uv = black_uv = None
best_gold = 9
BOARD_GOLD = np.array([0.97, 0.70, 0.20])  # the board's helmet, lit side
for p in me.polygons:
    c = p.center
    if c.z < Z0 + 0.1 or abs(c.x - CX) > 0.25 or cape[p.vertices[0]] > 0.5: continue
    u = sum((uv[li].uv for li in p.loop_indices), Vector((0, 0))) / p.loop_total
    r, g, b = px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
    if r + g + b < 0.12 and black_uv is None: black_uv = u.copy()
    d = float(np.abs(np.array([r, g, b]) - BOARD_GOLD).sum())
    if d < best_gold: best_gold, gold_uv = d, u.copy()
if len(args) > 2:  # another gold: the texel nearest it, over the whole texture, in the middle of a block of 4x4 as like
    want = np.array([float(c) for c in args[2].split(",")])
    blocks = px[:h // 4 * 4, :w // 4 * 4, :3].reshape(h // 4, 4, w // 4, 4, 3)
    spread = blocks.max(axis=(1, 3)) - blocks.min(axis=(1, 3))
    cost = np.abs(blocks.mean(axis=(1, 3)) - want).sum(-1) + 2 * spread.sum(-1)
    by, bx = np.unravel_index(np.argmin(cost), cost.shape)
    gold_uv = Vector(((bx * 4 + 2) / w, (by * 4 + 2) / h))
    best_gold = float(np.abs(blocks[by, :, bx].mean(axis=(0, 1)) - want).sum())
    print("gold asked", want, "got", blocks[by, :, bx].mean(axis=(0, 1)))
print("gold uv", gold_uv, "gold off by %.2f" % best_gold, "black uv", black_uv)

# The generated helmet out: its gold and black faces above the shoulders, wings and all (not the cape, nor the neck's
# skin, which goes up into the new one).
def texel(f):
    u = sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
    return px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
bm = bmesh.new(); bm.from_mesh(me)
uvl = bm.loops.layers.uv["UVMap"]
def helmet_colour(f):
    r, g, b = texel(f)
    return (r > 0.5 and b < 0.35) or r + g + b < 0.3
old = [f for f in bm.faces if all(v.co.z > 3.2 and abs(v.co.x - CX) < 0.75 and cape[v.index] < 0.5 for v in f.verts)
       and (helmet_colour(f) or f.calc_center_median().z > Z0 + 0.12)]
print("old helmet faces", len(old))
bmesh.ops.delete(bm, geom=old, context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()

# The neck under it thinned (05/12, v2: the board's is about half as deep as the generated one): above 3.30, out of
# sight but for the nape, its back drawn in towards the front, so the helmet's back can be thin and stop above the cape.
bm = bmesh.new(); bm.from_mesh(me)
for v in bm.verts:
    x, y, z = v.co
    if z > 3.30 and y > 0.15 and abs(x - 0.10) < 0.3 and cape[v.index] < 0.5:
        v.co.y = 0.15 + (y - 0.15) * (1 - 0.45 * min(1.0, (z - 3.30) / 0.1))
# the old neck's ragged back edge (skin, some of it on the cape's edge), which would stick out between the nape and the cape
uvl = bm.loops.layers.uv["UVMap"]
def shard(f):
    c = f.calc_center_median()
    if c.z < 3.28 or c.y < 0.22 or abs(c.x - 0.10) > 0.3: return False
    r, g, b = texel(f)
    return r > 0.5 and b < r
bmesh.ops.delete(bm, geom=[f for f in bm.faces if shard(f)], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()

# --- the new helmet, in its own mesh (joined at the end) ---
HP = {"ROOTS": [[-0.018, 0.224, 3.67], [0.0312, 0.3055, 3.5414]], "POLAR": [[0.8, 0.715], [0.644, 0.452], [0.8289, 0.45], [0.27, 0.335]], "SW": [1.13, 0.37], "HW": [0.095, 0.0712, 0.0956, 0.0383], "TH": 0.044, "TW": 0.0, "WP": 0.3933}  # wing parameters (v16): two wings a side on the v14 footing, each forking into two feathers; v17: the lowest feather turned down to 15 degrees
# v9 (06/12): the dome, brow, T and cheeks written by Codex from the six reference views (every vertex given, checked by
# it against them in a render loop: scratchpad casque_codex.py), fed into this bmesh; the wings are the v8's feathers,
# fitted to the same views by a silhouette search. Codex's points: (out from the axis, absolute y, height).
hb = bmesh.new()
# which faces are details, for the bake (steel_finish): 1 the ribs' and boss's dark gunmetal, 0.5 a bright rivet
# (made before any face: a layer added later loses the faces already held)
SFL = hb.faces.layers.float.new("sf")
gold, black = [], []
AXE = 0.105
OR = 0
NOIR = 1

# Demi-coques de la proue à la nuque. Chaque triplet donne la distance
# à l'axe, la profondeur (l'avant est en -Y) et l'altitude.
DOME = (
    (0.000, 0.220, 3.905),
    (0.000, 0.072, 3.849),
)
EPAULE_DOME = (
    (0.000, -0.024, 3.745),
    (0.047, 0.018, 3.766),
    (0.092, 0.074, 3.754),
    (0.135, 0.163, 3.810),
    (0.123, 0.258, 3.810),
    (0.109, 0.335, 3.796),
    (0.067, 0.400, 3.781),
    (0.000, 0.414, 3.761),
)
SOURCIL = (
    (0.000, -0.062, 3.615),
    (0.061, -0.006, 3.635),
    (0.130, 0.090, 3.670),
    (0.179, 0.169, 3.715),
    (0.193, 0.247, 3.725),
    (0.179, 0.353, 3.718),
    (0.116, 0.405, 3.680),
    (0.000, 0.433, 3.664),
)
HAUT_JOUE = (
    (0.047, -0.043, 3.567),
    (0.078, -0.013, 3.584),
    (0.146, 0.085, 3.618),
    *SOURCIL[3:],
)
PAN_JOUE = (
    (0.047, -0.043, 3.431),
    (0.104, 0.006, 3.448),
    (0.157, 0.102, 3.463),
    (0.175, 0.174, 3.510),
    (0.188, 0.260, 3.522),
    (0.171, 0.354, 3.507),
    (0.108, 0.406, 3.486),
    (0.000, 0.429, 3.462),
)
OURLET = (
    (0.047, -0.043, 3.297),
    (0.058, -0.043, 3.297),
    (0.155, 0.103, 3.382),
    (0.212, 0.202, 3.423),
    (0.215, 0.281, 3.438),
    (0.207, 0.367, 3.433),
    (0.148, 0.415, 3.412),
    (0.000, 0.430, 3.379),
)
# Périmètre continu d'une aile, du haut de l'emplanture à son talon.
BORD_AILE = (
    (.152, .178, 3.775),
    (.174, .215, 3.786),
    (.194, .365, 3.907),
    (.416, .640, 4.188),
    (.398, .544, 3.977),
    (.310, .381, 3.838),
    (.434, .505, 3.954),
    (.399, .432, 3.795),
    (.269, .213, 3.696),
    (.409, .371, 3.756),
    (.354, .277, 3.640),
    (.264, .164, 3.613),
    (.337, .278, 3.599),
    (.267, .179, 3.544),
    (.217, .157, 3.544),
    (.159, .224, 3.571),
)
# Arête saillante de chaque plume sur ses faces avant et arrière.
ARETES_PLUMES = (
    ((.239, .301, 3.869), (.232, .402, 3.873)),
    ((.276, .263, 3.785), (.284, .344, 3.771)),
    ((.274, .198, 3.652), (.285, .292, 3.655)),
    ((.237, .143, 3.591), (.243, .244, 3.587)),
)
PLUMES = ((1, 2, 3, 4, 5), (5, 6, 7, 8), (8, 9, 10, 11), (11, 12, 13, 14))
MOYEUX = ((.204, .164, 3.694), (.221, .289, 3.692))



# v12 (the user: no flare at the helmet's bottom, its side panels widening steadily from the dome down, as on the
# original): each ring's sides and back set on one straight slope, measured on the reference's back and front views;
# the points by the T (y < 0.05) stay, those between blend in.
def _pente(ring):
    z = max(ring, key=lambda p: p[0])[2]
    k = (0.183 + (3.72 - z) * 0.152) / max(p[0] for p in ring)
    return tuple((x * (1 + (k - 1) * min(1.0, max(0.0, (y - 0.05) / 0.10))), y, z2) for x, y, z2 in ring)
SOURCIL, PAN_JOUE, OURLET = map(_pente, (SOURCIL, PAN_JOUE, OURLET))
# v13 (the user: at the back too, no flare at the bottom): the rim's back corners go down to z 3.40 on the same slope,
# so seen from behind the sides run straight to sharp corners instead of curling in under a bulge
OURLET = tuple((0.183 + (3.72 - 3.40) * 0.152, y, 3.40) if abs(y - 0.367) < 1e-3 else (x, y, min(z, 3.395)) if abs(y - 0.415) < 1e-3 else (x, y, z)
               for x, y, z in OURLET)
HAUT_JOUE = HAUT_JOUE[:3] + SOURCIL[3:]

class Casque:
    def __init__(self):
        self.sommets = []
        self.faces = []
        self.materiaux = []
        self.indices = {}

    def sommet(self, point):
        point = tuple(round(valeur, 6) for valeur in point)
        if point not in self.indices:
            self.indices[point] = len(self.sommets)
            self.sommets.append((AXE + point[0], point[1], point[2]))
        return self.indices[point]

    def face(self, points, materiau=OR):
        indices = tuple(dict.fromkeys(self.sommet(point) for point in points))
        if len(indices) >= 3:
            self.faces.append(indices)
            self.materiaux.append(materiau)

    def panneaux(self, a, b, materiau=OR):
        for i in range(len(a) - 1):
            self.face((a[i], b[i], b[i + 1], a[i + 1]), materiau)

    def calotte(self, cote):
        apex, crete = DOME
        for dedans in (False, True):
            materiau = NOIR if dedans else OR

            def section(points):
                return tuple(
                    (cote * (x * .91 if dedans else x),
                     .22 + (y - .22) * (.947 if dedans else 1),
                     z - .018 if dedans and z > 3.64 else z)
                    for x, y, z in points
                )

            a, c = section((apex, crete))
            epaule, front, joue, pan, bas = map(
                section, (EPAULE_DOME, SOURCIL, HAUT_JOUE, PAN_JOUE, OURLET)
            )
            self.face((a, c, epaule[1]), materiau)
            self.face((c, epaule[0], epaule[1]), materiau)
            for i in range(1, len(epaule) - 1):
                self.face((a, epaule[i], epaule[i + 1]), materiau)
            self.panneaux(epaule, front, materiau)
            self.panneaux(joue[2:], front[2:], materiau)
            self.panneaux(joue, pan, materiau)
            self.panneaux(pan, bas, materiau)
            # Le bord du T rejoint le bord libre de la nuque par l'ourlet.
            bord = front[:3] + joue[2::-1] + (pan[0],) + bas
            if dedans:
                self.panneaux(dehors, bord)
            else:
                dehors = bord

    def fond_visiere(self, cote):
        # Écran intérieur en retrait des arêtes du T, au-dessus du
        # bord libre. Le volume de la calotte reste creux.
        centrale = (
            (0.000, -.022, 3.298),
            (0.000, -.021, 3.556),
            (0.000,  .003, 3.632),
        )
        laterale = (
            (.072, -.018, 3.298),
            (.073, -.011, 3.576),
            (.072,  .048, 3.653),
        )
        tempe = (
            (.139,  .143, 3.595),
            (.142,  .170, 3.670),
        )
        milieu, bord, patte = (
            tuple((x * cote, y, z) for x, y, z in profil)
            for profil in (centrale, laterale, tempe)
        )
        self.panneaux(milieu, bord, NOIR)
        self.panneaux(bord[1:], patte, NOIR)

    def aile(self, cote):
        def miroir(point):
            x, y, z = point
            return cote * x, y, z

        bord = tuple(map(miroir, BORD_AILE))
        for face_aile, moyeu in enumerate(MOYEUX):
            centre = miroir(moyeu)
            for chemin, cretes in zip(PLUMES, ARETES_PLUMES):
                crete = miroir(cretes[face_aile])
                contour = (centre, *(bord[i] for i in chemin))
                for a, b in zip(contour, contour[1:] + contour[:1]):
                    self.face((crete, a, b))
            emplanture = (bord[14], bord[15], bord[0], bord[1])
            for a, b in zip(emplanture, emplanture[1:]):
                self.face((centre, a, b))


_c = Casque()
for _cote in (-1, 1):
    _c.calotte(_cote); _c.fond_visiere(_cote)
_vs = [hb.verts.new(p) for p in _c.sommets]
for _f, _m in zip(_c.faces, _c.materiaux):
    try:
        hb.faces.new([_vs[i] for i in _f]).material_index = _m
    except ValueError:  # a face already there (the lining meets the shell on the middle line)
        pass
bmesh.ops.triangulate(hb, faces=list(hb.faces), quad_method='FIXED')
bmesh.ops.recalc_face_normals(hb, faces=list(hb.faces))
for _f in hb.faces:
    (black if _f.material_index == NOIR else gold).append(_f); _f.material_index = 0

# The wings (v10, the user: a fan of separate feathers, daylight between them, a jagged edge, as on Codex's views;
# v11: from above each wing a broad V opening forwards and outwards, the lower feathers' tips well forward;
# v12: those tips moved back again, half way, so the profile shows them past the dome as the original's does;
# v13: the roots first put where the original has them, then the feathers turned to fit, by iteration;
# v14: the same diagonal moved 0.04 lower and 0.09 forwards, by the ear; every feather's flat face to the front;
# v15: the sweep back graded, from 20 degrees for the lowest feather to 65 for the big top one;
# v16: back to the original's 3/4 look: two wings a side, each forking into two feathers in a fan, on the v14 footing;
# v17: the lowest feather (the lower wing's outer one) turned down, 27 to 15 degrees above level, seen from the front):
# each wing two straight lancets from one root on the dome's side to their own tips, broad and overlapping at the root;
# a lancet is pointed at both ends, broadest WP of the way out, a diamond in section (a ridge down its middle),
# its breadth across the fan (the plane through the wing's roots and tips), turned by TW about its own axis.
def lancet(root, tip, nf, hw, th, tw, wp):
    d = (tip - root).normalized()
    side = Vector((0, -1, 0)).cross(d).normalized()  # v14 (the user): every feather's flat face turned to the front
    side = (Matrix.Rotation(tw, 3, d) @ side).normalized(); up = d.cross(side).normalized()
    rows = []
    # rows along the lancet: (how far out, breadth, thickness), a point at the tip
    for a, w, t in ((0.0, 0.3, 0.5), (wp * 0.4, 0.8, 1.0), (wp, 1.0, 1.0), (0.5 + wp * 0.5, 0.65, 0.7), (1.0, 0.0, 0.0)):
        c = root + (tip - root) * a
        if a == 1.0:
            T = hb.verts.new(c); rows.append((T, T, T, T)); continue
        rows.append((hb.verts.new(c - side * (hw * w)), hb.verts.new(c + up * (th * t)), hb.verts.new(c + side * (hw * w)), hb.verts.new(c - up * (th * t))))
    for (l0, u0, r0, d0), (l1, u1, r1, d1) in zip(rows, rows[1:]):
        for f in ((l0, l1, u1, u0), (u0, u1, r1, r0), (r0, r1, d1, d0), (d0, d1, l1, l0)):
            f = list(dict.fromkeys(f))
            if len(f) >= 3: gold.append(hb.faces.new(f))
    l0, u0, r0, d0 = rows[0]
    gold.append(hb.faces.new((l0, d0, r0, u0)))  # the root's end
# roots on the dome's side, from its shoulder down; tips out from the middle, back from the face, height
# v13 (the user: the wings' footing first, as on the original): the roots run up a diagonal on the dome's side, from
# low at the back to the middle at the top; each root is given as (depth under the dome's surface, y, z), its x found
# by casting a ray at the dome from outside.
_dome = BVHTree.FromBMesh(hb)
def _surface(sd, y, z):
    hit = _dome.ray_cast(Vector((CX + sd * 1.0, y, z)), Vector((-sd, 0, 0)))[0]
    return abs(hit.x - CX) if hit is not None else 0.15
for sd in (-1, 1):
    R = [Vector((CX + sd * (_surface(sd, r[1], r[2]) - r[0]), r[1], r[2])) for r in HP["ROOTS"]]
    # v15 (the user: the lowest feather hardly swept back, then each one more, up to the big top one, the most): each
    # feather given by its rise and length from its root; its sweep back, seen from above, runs evenly from SW[0] (the
    # top feather) to SW[1] (the lowest), in radians from straight out
    # v16 (the user: back to the original's 3/4 look, two wings each splitting in two, in a fan; the v14 footing kept):
    # two roots on the v14 diagonal, the upper and the lower wing; each root carries two feathers (POLAR 0-1 the upper
    # wing, 2-3 the lower), broad and overlapping at the root so each pair reads as one blade forking towards its tips
    T = []
    for k, (rise, ln) in enumerate(HP["POLAR"]):
        sw = HP["SW"][0] + (HP["SW"][1] - HP["SW"][0]) * k / (len(HP["POLAR"]) - 1)
        T.append(R[k // 2] + Vector((sd * math.cos(rise) * math.cos(sw), math.cos(rise) * math.sin(sw), math.sin(rise))) * ln)
    for k in range(len(T)):
        lancet(R[k // 2], T[k], None, HP["HW"][k], HP["TH"], sd * HP["TW"], HP["WP"])
# --- science-fiction details (06/12, the user: "détails science fiction plus marqués sur le casque", after his
# reference 1): built in relief rather than painted, since the helmet's square of texture is some 230 texels wide and
# the light on facets reads further than a line in it: a round boss over each ear with a black lens, as on the
# reference; raised ribs, two down the dome either side of its middle and one round the back above the rim, edging
# its panels; a row of rivets along the rim. On by default; SF=0 in the environment leaves them out.
import os
SF = os.environ.get("SF", "1") != "0"
def _mark(faces, v):
    for f in faces: f[SFL] = v
def _hit(o, d):
    loc, nrm, _, _ = _dome.ray_cast(Vector(o), Vector(d).normalized())
    if loc is None: return None
    return loc, (nrm if nrm.dot(Vector(d)) < 0 else -nrm).normalized()
def _ring(c, n, r, k=16):
    a = n.orthogonal().normalized(); b = n.cross(a)
    return [hb.verts.new(c + (a * math.cos(2 * math.pi * i / k) + b * math.sin(2 * math.pi * i / k)) * r) for i in range(k)]
def _band(r0, r1, to):
    for i in range(len(r0)):
        to.append(hb.faces.new((r0[i], r0[(i + 1) % len(r0)], r1[(i + 1) % len(r1)], r1[i])))
def ear_disc(c, n, r=0.058):
    base = _ring(c - n * 0.004, n, r); top = _ring(c + n * 0.024, n, r)
    lip = _ring(c + n * 0.03, n, r * 0.82); well = _ring(c + n * 0.03, n, r * 0.62)
    floor = _ring(c + n * 0.016, n, r * 0.58)
    n0 = len(gold)
    _band(base, top, gold); _band(top, lip, gold); _band(lip, well, gold); _band(well, floor, gold)
    _mark(gold[n0:], 1.0)
    lens = hb.verts.new(c + n * 0.024)  # a shallow dome of black glass in the well
    for i in range(len(floor)): black.append(hb.faces.new((floor[i], floor[(i + 1) % len(floor)], lens)))
    for i in range(0, 16, 4):  # four rivets round its rim
        a = n.orthogonal().normalized(); b = n.cross(a); t = 2 * math.pi * (i + 2) / 16
        rivet(c + n * 0.027 + (a * math.cos(t) + b * math.sin(t)) * r * 0.91, n, 0.007)
def rivet(c, n, r=0.008):
    ring = _ring(c - n * 0.002, n, r, 6); top = hb.verts.new(c + n * r * 0.9)
    n0 = len(gold)
    for i in range(6): gold.append(hb.faces.new((ring[i], ring[(i + 1) % 6], top)))
    _mark(gold[n0:], 0.5)
def rib(points, w=0.011, h=0.012):
    rows = []; n0 = len(gold)
    for i, (p, n) in enumerate(points):
        h_ = h * (0.25 + 0.75 * max(0.0, math.sin(math.pi * i / (len(points) - 1))) ** 0.4)  # easing into the shell at both ends
        t = (points[min(i + 1, len(points) - 1)][0] - points[max(i - 1, 0)][0]).normalized(); sd = n.cross(t).normalized()
        rows.append([hb.verts.new(p - sd * w - n * 0.003), hb.verts.new(p - sd * w * 0.45 + n * h_),
                     hb.verts.new(p + sd * w * 0.45 + n * h_), hb.verts.new(p + sd * w + n * 0.003)])
    for a, b in zip(rows, rows[1:]):
        for j in range(3): gold.append(hb.faces.new((a[j], b[j], b[j + 1], a[j + 1])))
    for e in (rows[0], rows[-1]): gold.append(hb.faces.new(e if e is rows[-1] else e[::-1]))
    _mark(gold[n0:], 1.0)
if SF:
    for sd in (-1, 1):
        e = _hit((CX + sd, 0.225, 3.53), (-sd, 0, 0))
        if e: ear_disc(e[0], e[1])
        # the dome's ribs, from over the brow to the nape, seen from above 0.045 either side of its middle
        pts = [_hit((CX + sd * 0.045, y, 4.3), (0, 0, -1)) for y in np.linspace(0.07, 0.44, 30)]
        pts = [q for q in pts if q and q[0].z > 3.48]
        if len(pts) > 2: rib(pts, 0.016, 0.02)
        # round the back above the rim, from behind the ear to the nape's middle
        pts = [_hit((CX + sd * math.cos(a), 0.2 + math.sin(a), 3.47), (-sd * math.cos(a), -math.sin(a), 0))
               for a in np.linspace(0.3, 1.5, 24)]
        pts = [q for q in pts if q]
        if len(pts) > 2: rib(pts, 0.013, 0.016)
        # rivets down the rim's front, by the cheek
        for y in (0.04, 0.11, 0.18):
            q = _hit((CX + sd, y, 3.31), (-sd, 0, 0))
            if q: rivet(q[0], q[1], 0.011)
bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])
hb.faces.index_update()

# --- a steel finish for the helmet (06/12, the user: a metal, from two references of worn polished steel) ---
# The helmet's shell (not its black visor) is unwrapped into an unused square of the body's texture atlas, found by
# rasterising every UV island of the model (thor-e2b's atlas, 4096: free between u 0.9375-0.996, v 0.133-0.191), and a
# procedural steel baked there: its colour into the atlas, its roughness and metalness into a small metallicRoughness
# map shared by the whole model (the body elsewhere as before, rough 0.8, not metal). The edges catch the light
# (a Bevel-node mask on the flat facets), scratches, and grime in the hollows.
RECT = (0.9385, 0.1340, 0.9950, 0.1905)
METALS = {  # linear base colour, roughness, edge lightening, scratches, grime, rust, brushed streaks
    "poli": dict(base=(0.74, 0.76, 0.80), rough=0.14, edge=0.25, scratch=0.25, grime=0.25, rust=0.0, brush=0.05),
    "use": dict(base=(0.42, 0.43, 0.45), rough=0.42, edge=0.55, scratch=0.6, grime=0.85, rust=0.7, brush=0.15),
    "bleute": dict(base=(0.20, 0.235, 0.29), rough=0.28, edge=0.7, scratch=0.45, grime=0.5, rust=0.2, brush=0.08),
    # 06/12: the base colour from a tileable worn-steel swatch drawn by Codex (codex-imagegen), box-projected
    "codex": dict(base=(1.0, 1.0, 1.0), rough=0.32, edge=0.45, scratch=0.25, grime=0.6, rust=0.15, brush=0.0,
                  img="thor-acier-codex.jpg", tile=7.0),
}
def steel_finish(ob, black_idx, name):
    P = METALS[name]
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.cycles.device = 'CPU'
    body_img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
    W, H = body_img.size
    # the shell's own UVs, packed into RECT (the visor keeps its black texel)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    for p in ob.data.polygons: p.select = p.index not in black_idx
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.02, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    uvl = ob.data.uv_layers["UVMap"]
    for p in ob.data.polygons:
        if p.index in black_idx: continue
        for li in p.loop_indices:
            u, v = uvl.data[li].uv
            uvl.data[li].uv = (RECT[0] + u * (RECT[2] - RECT[0]), RECT[1] + v * (RECT[3] - RECT[1]))
    # the steel, as a node tree whose emission is baked (its colour, then roughness and metalness)
    m = bpy.data.materials.new("acier"); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
    for n in list(N): N.remove(n)
    out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
    tc = N.new("ShaderNodeTexCoord")
    def node(t, **kw):
        n = N.new(t)
        for k, v in kw.items():
            if k in n.inputs: n.inputs[k].default_value = v
            else: setattr(n, k, v)
        return n
    def math_(op, a, b=None, clamp=True):
        n = node("ShaderNodeMath", operation=op); n.use_clamp = clamp
        for i, x in enumerate((a, b)):
            if x is None: continue
            if isinstance(x, (int, float)): n.inputs[i].default_value = x
            else: L.new(x, n.inputs[i])
        return n.outputs[0]
    # edges: where the bevelled normal leaves the facet's own
    bev = node("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.008
    geo = node("ShaderNodeNewGeometry")
    dot = node("ShaderNodeVectorMath", operation='DOT_PRODUCT'); L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs["Normal"], dot.inputs[1])
    edge = math_('MULTIPLY', math_('SUBTRACT', 0.985, dot.outputs["Value"]), 12.0)
    # scratches: thin streaks of a stretched noise, cut by a threshold
    sv = node("ShaderNodeMapping"); sv.inputs["Scale"].default_value = (90, 6, 6); L.new(tc.outputs["Object"], sv.inputs[0])
    sn = node("ShaderNodeTexNoise"); sn.inputs["Scale"].default_value = 3.0; sn.inputs["Detail"].default_value = 4; L.new(sv.outputs[0], sn.inputs[0])
    scr = math_('MULTIPLY', math_('SUBTRACT', sn.outputs[0], 0.62), 6.0)
    # brushed streaks and broad grime/rust patches
    bn = node("ShaderNodeTexNoise"); bn.inputs["Scale"].default_value = 60.0; L.new(sv.outputs[0], bn.inputs[0])
    gn = node("ShaderNodeTexNoise"); gn.inputs["Scale"].default_value = 9.0; gn.inputs["Detail"].default_value = 6; L.new(tc.outputs["Object"], gn.inputs[0])
    ao = node("ShaderNodeAmbientOcclusion", samples=16); ao.inputs["Distance"].default_value = 0.05
    grime = math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', 1.0, ao.outputs["AO"]), 2.0), math_('ADD', gn.outputs[0], 0.3))
    rn = node("ShaderNodeTexNoise"); rn.inputs["Scale"].default_value = 12.0; rn.inputs["Detail"].default_value = 8; L.new(tc.outputs["Object"], rn.inputs[0])
    rust = math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', rn.outputs[0], 0.54), 6.0), P["rust"])
    # colour: base, streaks, lighter edges and scratches, darker hollows, rust
    def mix(a, b, f, blend='MIX'):
        n = node("ShaderNodeMix", data_type='RGBA', blend_type=blend)
        for sock, x in ((6, a), (7, b)):
            if isinstance(x, tuple): n.inputs[sock].default_value = (*x, 1)
            else: L.new(x, n.inputs[sock])
        if isinstance(f, (int, float)): n.inputs[0].default_value = f
        else: L.new(f, n.inputs[0])
        return n.outputs[2]
    c = mix(P["base"], tuple(min(1, x * 1.12) for x in P["base"]), math_('MULTIPLY', bn.outputs[0], P["brush"] * 8))
    if "img" in P:  # the swatch, tiled TILE times a metre, projected along each facet's main axis
        import os
        mp = node("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (P["tile"],) * 3; L.new(tc.outputs["Object"], mp.inputs[0])
        ti = node("ShaderNodeTexImage", projection='BOX', projection_blend=0.2)
        ti.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), P["img"]))
        L.new(mp.outputs[0], ti.inputs[0]); c = ti.outputs[0]
    if "sf" in ob.data.attributes:  # the science-fiction details: gunmetal ribs and boss, bright rivets
        fac = node("ShaderNodeAttribute", attribute_name="sf").outputs["Fac"]
        c = mix(c, (0.1, 0.11, 0.13), math_('MULTIPLY', math_('GREATER_THAN', fac, 0.75), 0.85))
        c = mix(c, (0.92, 0.94, 0.97), math_('SUBTRACT', math_('GREATER_THAN', fac, 0.25), math_('GREATER_THAN', fac, 0.75)))
    c = mix(c, (0.88, 0.9, 0.93), math_('MULTIPLY', edge, P["edge"]))
    c = mix(c, (0.85, 0.87, 0.9), math_('MULTIPLY', scr, P["scratch"]))
    c = mix(c, (0.12, 0.12, 0.13), math_('MULTIPLY', grime, P["grime"]))
    c = mix(c, (0.36, 0.17, 0.08), rust)
    rough = math_('ADD', math_('SUBTRACT', P["rough"], math_('MULTIPLY', edge, 0.12)), math_('MULTIPLY', rust, 0.5))
    metal = math_('SUBTRACT', 1.0, math_('MULTIPLY', rust, 0.9))
    comb = node("ShaderNodeCombineColor"); L.new(rough, comb.inputs[1]); L.new(metal, comb.inputs[2])
    tex = node("ShaderNodeTexImage"); N.active = tex
    ob.data.materials.clear(); ob.data.materials.append(m)
    sc.render.bake.use_clear = False; sc.render.bake.margin = 3; sc.render.bake.target = 'IMAGE_TEXTURES'
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    # the visor's faces are not baked: hide them from the bake by giving them a hole in the UV square? they keep the
    # black texel, which the bake would paint; so bake a copy of the shell alone
    shell = ob.copy(); shell.data = ob.data.copy(); bpy.context.scene.collection.objects.link(shell)
    bs = bmesh.new(); bs.from_mesh(shell.data); bs.faces.ensure_lookup_table()
    bmesh.ops.delete(bs, geom=[bs.faces[i] for i in black_idx], context='FACES'); bs.to_mesh(shell.data); bs.free()
    bpy.ops.object.select_all(action='DESELECT'); shell.select_set(True); bpy.context.view_layer.objects.active = shell
    L.new(c, em.inputs[0]); tex.image = body_img
    bpy.ops.object.bake(type='EMIT')
    mr = bpy.data.images.new("metal_rough", 1024, 1024, alpha=False); mr.colorspace_settings.name = 'Non-Color'
    mr.pixels = np.tile(np.array([0.0, 0.8, 0.0, 1.0], np.float32), 1024 * 1024)
    L.new(comb.outputs[0], em.inputs[0]); tex.image = mr
    bpy.ops.object.bake(type='EMIT')
    bpy.data.objects.remove(shell)
    ob.data.materials.clear(); ob.data.materials.append(me.materials[0])
    # the body's material reads the map: G roughness, B metalness (glTF's metallicRoughness)
    bt = me.materials[0].node_tree; bsdf = bt.nodes["Principled BSDF"]
    mt = bt.nodes.new("ShaderNodeTexImage"); mt.image = mr
    sep = bt.nodes.new("ShaderNodeSeparateColor"); bt.links.new(mt.outputs[0], sep.inputs[0])
    bt.links.new(sep.outputs[1], bsdf.inputs["Roughness"]); bt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    mr.pack(); body_img.pack()
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else sc.render.engine

helm_me = bpy.data.meshes.new("casque"); hb.to_mesh(helm_me)
helm_me.uv_layers.new(name="UVMap")
bi = {f.index for f in black}
for p in helm_me.polygons:
    p.use_smooth = False
    for li in p.loop_indices:
        helm_me.uv_layers["UVMap"].data[li].uv = black_uv if p.index in bi else gold_uv
hb.free()
helm = bpy.data.objects.new("casque", helm_me); bpy.context.scene.collection.objects.link(helm)
helm_me.materials.append(me.materials[0])
print("helmet faces", len(helm_me.polygons))
if METAL: steel_finish(helm, bi, METAL)
if "sf" in helm_me.attributes: helm_me.attributes.remove(helm_me.attributes["sf"])  # the bake's alone, not exported

bpy.ops.object.select_all(action="DESELECT")
helm.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst)
